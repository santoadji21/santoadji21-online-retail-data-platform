"""Model ML di atas gold (spec halaman lanjutan, irisan B): klaster pelanggan (K-Means) dan model churn (regresi logistik).

Semua deterministik: seed tetap, urutan baris tetap (customer_id), jadi dua kali jalan atas data yang sama menghasilkan
keluaran identik (aturan idempotent PLAN). Hanya angka agregat yang dicatat ke `ops.model_runs`; skor per pelanggan
hanya ada di `gold.customer_churn_score` (tidak pernah keluar lewat API/UI).

Churn: label = tidak ada order dalam HORIZON_DAYS hari sesudah tanggal potret (dbt `customer_churn_features`). Pemisahan MENURUT
WAKTU: potret uji = TEST_SNAPSHOTS potret berlabel terakhir; potret latih dihentikan sehingga jendela label-nya (potret + HORIZON_DAYS)
tidak masuk ke periode uji (tanpa kebocoran label). Metrik dihitung hanya pada data uji.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date

import numpy as np
import psycopg
from psycopg.types.json import Jsonb
from sklearn.cluster import KMeans
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, precision_score, recall_score, roc_auc_score, roc_curve, silhouette_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from retail_pipeline.config import GOLD_SCHEMA, Settings

log = logging.getLogger(__name__)

SEED = 20261130
HORIZON_DAYS = 90
TEST_SNAPSHOTS = 3
THRESHOLD = 0.5
BAND_EDGES = (0.4, 0.7)  # LOW < 0.4 <= MEDIUM < 0.7 <= HIGH
K_RANGE = range(3, 7)
FEATURES = ("recency_days", "tenure_days", "orders", "revenue", "orders_90d", "revenue_90d", "avg_gap_days")

# {schema} = gold (bawaan) atau gold_next saat pipeline membangun kandidat gold (write-audit-publish, PLAN 14.2).
FEATURE_SQL = (
    "SELECT snapshot_date, is_scoring, customer_id, recency_days, tenure_days, orders, revenue::float8, "
    "orders_90d, revenue_90d::float8, avg_gap_days::float8, churned "
    "FROM {schema}.customer_churn_features ORDER BY snapshot_date, customer_id"
)


@dataclass
class Features:
    snapshot: list[date]
    scoring: np.ndarray  # bool
    customer_id: np.ndarray
    x: np.ndarray  # (n, len(FEATURES)), sudah log1p
    churned: np.ndarray  # float; nan untuk potret skor


def load_features(conn: psycopg.Connection, schema: str = GOLD_SCHEMA) -> Features:
    rows = conn.execute(FEATURE_SQL.format(schema=schema)).fetchall()
    if not rows:
        raise ValueError(f"{schema}.customer_churn_features kosong; jalankan dbt build dulu")
    return Features(
        snapshot=[r[0] for r in rows],
        scoring=np.array([r[1] for r in rows], dtype=bool),
        customer_id=np.array([r[2] for r in rows], dtype=np.int64),
        x=np.log1p(np.array([r[3:10] for r in rows], dtype=float)),
        churned=np.array([np.nan if r[10] is None else float(r[10]) for r in rows]),
    )


def band_of(p: float) -> str:
    return "LOW" if p < BAND_EDGES[0] else "MEDIUM" if p < BAND_EDGES[1] else "HIGH"


def _model() -> object:
    return make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000, random_state=SEED))


ROC_POINTS = 51  # titik kurva ROC yang disimpan (fpr 0, 0.02, ..., 1); cukup halus untuk grafik, tetap kecil di JSON
CALIBRATION_BINS = 10


def evidence(y_test: np.ndarray, proba: np.ndarray, model: object) -> dict:
    """Bukti kualitas model untuk grafik dashboard (PLAN 14.5): hanya agregat atas data uji, tanpa baris pelanggan.

    - roc: TPR pada grid FPR tetap (interpolasi kurva ROC), jadi ukurannya tidak bergantung jumlah baris uji.
    - confusion: TP/FP/TN/FN pada THRESHOLD (dasar presisi dan recall).
    - calibration: per bin probabilitas, rata-rata prediksi vs porsi churn sesungguhnya (bin kosong dilewati).
    - feature_weights: koefisien regresi logistik per fitur (fitur log1p lalu distandarkan; tanda = arah pengaruh).
    """
    fpr, tpr, _ = roc_curve(y_test, proba)
    grid = np.linspace(0, 1, ROC_POINTS)
    roc_tpr = np.interp(grid, fpr, tpr)
    roc_tpr[0] = 0.0
    pred = (proba >= THRESHOLD).astype(int)
    tn, fp, fn, tp = (int(v) for v in confusion_matrix(y_test, pred, labels=[0, 1]).ravel())
    edges = np.linspace(0, 1, CALIBRATION_BINS + 1)
    which = np.clip(np.digitize(proba, edges[1:-1]), 0, CALIBRATION_BINS - 1)
    calibration = []
    for b in range(CALIBRATION_BINS):
        sel = which == b
        if sel.any():
            calibration.append(
                {
                    "lower": round(float(edges[b]), 2),
                    "upper": round(float(edges[b + 1]), 2),
                    "predicted": round(float(proba[sel].mean()), 6),
                    "actual": round(float(y_test[sel].mean()), 6),
                    "count": int(sel.sum()),
                }
            )
    coef = model.named_steps["logisticregression"].coef_[0]
    return {
        "roc": [{"fpr": round(float(x), 4), "tpr": round(float(y), 6)} for x, y in zip(grid, roc_tpr, strict=True)],
        "confusion": {"tp": tp, "fp": fp, "tn": tn, "fn": fn},
        "calibration": calibration,
        "feature_weights": [{"feature": name, "weight": round(float(w), 6)} for name, w in zip(FEATURES, coef, strict=True)],
    }


def train_churn(f: Features) -> dict:
    """Latih dan evaluasi (pemisahan menurut waktu), lalu beri skor potret terakhir dengan model yang dilatih ulang pada semua data berlabel."""
    labelled = ~f.scoring
    dates = sorted({d for d, lab in zip(f.snapshot, labelled, strict=True) if lab})
    if len(dates) <= TEST_SNAPSHOTS + 1:
        raise ValueError("potret berlabel terlalu sedikit untuk pemisahan latih/uji menurut waktu")
    test_dates = set(dates[-TEST_SNAPSHOTS:])
    test_from = dates[-TEST_SNAPSHOTS]
    snap = np.array(f.snapshot)
    is_test = labelled & np.isin(snap, list(test_dates))
    # Purge: jendela label potret latih tidak boleh menjangkau periode uji.
    is_train = labelled & np.array([(test_from - d).days >= HORIZON_DAYS for d in f.snapshot])
    if is_train.sum() == 0 or is_test.sum() == 0:
        raise ValueError("data latih atau uji kosong sesudah pemisahan")
    y_train, y_test = f.churned[is_train].astype(int), f.churned[is_test].astype(int)
    if len(set(y_train)) < 2 or len(set(y_test)) < 2:
        raise ValueError("label hanya satu kelas pada data latih atau uji")
    m = _model().fit(f.x[is_train], y_train)
    proba = m.predict_proba(f.x[is_test])[:, 1]
    pred = (proba >= THRESHOLD).astype(int)
    train_until = max(d for d, t in zip(f.snapshot, is_train, strict=True) if t)
    # Skor akhir: latih ulang pada semua data berlabel (lebih banyak riwayat); metrik di atas tetap milik model latih-saja.
    final = _model().fit(f.x[labelled], f.churned[labelled].astype(int))
    p_score = final.predict_proba(f.x[f.scoring])[:, 1]
    as_of = max(d for d, s in zip(f.snapshot, f.scoring, strict=True) if s)
    return {
        "metrics": {
            "as_of": as_of.isoformat(),
            "horizon_days": HORIZON_DAYS,
            "train_until": train_until.isoformat(),
            "test_from": test_from.isoformat(),
            "train_rows": int(is_train.sum()),
            "test_rows": int(is_test.sum()),
            "base_rate": round(float(y_test.mean()), 6),
            "auc": round(float(roc_auc_score(y_test, proba)), 6),
            "precision": round(float(precision_score(y_test, pred, zero_division=0)), 6),
            "recall": round(float(recall_score(y_test, pred, zero_division=0)), 6),
            "threshold": THRESHOLD,
            "scored_customers": int(f.scoring.sum()),
            **evidence(y_test, proba, m),
        },
        "scores": [(int(c), float(p)) for c, p in zip(f.customer_id[f.scoring], p_score, strict=True)],
        "as_of": as_of,
    }


def assign_labels(means: np.ndarray) -> list[str]:
    """Kunci label dari rata-rata (recency, orders, revenue) tiap klaster (skala asli).

    dormant = recency terbesar; high_value = revenue terbesar di sisanya; lalu yang order-nya terbanyak di sisanya = loyal bila
    recency-nya kurang dari separuh recency dormant, selain itu at_risk (sering beli tetapi sudah lama diam); new = order tersedikit
    di sisanya; sisanya occasional.
    """
    k = len(means)
    labels = [""] * k
    left = set(range(k))

    def take(key: str, col: int, hi: bool) -> int | None:
        if not left:
            return None
        pick = (max if hi else min)(sorted(left), key=lambda i: means[i][col])
        labels[pick] = key
        left.discard(pick)
        return pick

    dormant = take("dormant", 0, True)
    take("high_value", 2, True)
    loyal = take("loyal", 1, True)
    if loyal is not None and dormant is not None and means[loyal][0] >= means[dormant][0] / 2:
        labels[loyal] = "at_risk"
    take("new", 1, False)
    for i in left:
        labels[i] = "occasional"
    return labels


def cluster_customers(f: Features) -> dict:
    """K-Means atas (recency, orders, revenue) log-terstandar pada potret skor; k dipilih dengan silhouette tertinggi di K_RANGE."""
    idx = f.scoring
    raw = np.expm1(f.x[idx][:, [0, 2, 3]])  # recency_days, orders, revenue dalam skala asli
    z = StandardScaler().fit_transform(f.x[idx][:, [0, 2, 3]])
    best = None
    by_k = []  # bukti pemilihan k untuk grafik dashboard
    for k in K_RANGE:
        km = KMeans(n_clusters=k, n_init=10, random_state=SEED).fit(z)
        s = float(silhouette_score(z, km.labels_))
        by_k.append({"k": k, "silhouette": round(s, 6)})
        if best is None or s > best[0] + 1e-12:
            best = (s, k, km.labels_)
    sil, k, labels = best
    means = np.array([raw[labels == c].mean(axis=0) for c in range(k)])
    revenue = np.array([raw[labels == c, 2].sum() for c in range(k)])
    order = np.argsort(-revenue, kind="stable")  # nomor klaster = urutan porsi revenue turun (deterministik)
    names = assign_labels(means)
    n, total = len(labels), float(revenue.sum())
    summary = []
    for new_id, c in enumerate(order):
        cnt = int((labels == c).sum())
        summary.append(
            {
                "cluster": new_id,
                "label": names[c],
                "customers": cnt,
                "share_pct": round(100 * cnt / n, 2),
                "avg_recency_days": round(float(means[c][0]), 1),
                "avg_orders": round(float(means[c][1]), 2),
                "avg_revenue": round(float(means[c][2]), 2),
                "revenue_share_pct": round(100 * float(revenue[c]) / total, 2) if total else 0.0,
            }
        )
    as_of = max(d for d, s in zip(f.snapshot, f.scoring, strict=True) if s)
    return {"k": int(k), "silhouette": round(sil, 6), "as_of": as_of, "summary": summary, "silhouette_by_k": by_k}


def run_models(run_id: str, dsn: str | None = None, schema: str = GOLD_SCHEMA) -> dict:
    """Latih kedua model dari {schema}.customer_churn_features, tulis keluaran ke schema yang sama (DELETE+INSERT satu
    transaksi) dan metrik ke ops.model_runs; kembalikan ringkasan agregat. Pipeline memakai schema gold_next."""
    with psycopg.connect(dsn or Settings.from_env().postgres_dsn) as conn:
        f = load_features(conn, schema)
        churn = train_churn(f)
        clus = cluster_customers(f)
        with conn.transaction():
            conn.execute(f"DELETE FROM {schema}.customer_churn_score")
            with conn.cursor() as cur:
                cur.executemany(
                    f"INSERT INTO {schema}.customer_churn_score (customer_id, snapshot_date, churn_probability, risk_band, model_run_id) "
                    "VALUES (%s, %s, %s, %s, %s)",
                    [(c, churn["as_of"], round(p, 6), band_of(p), run_id) for c, p in churn["scores"]],
                )
            conn.execute(f"DELETE FROM {schema}.customer_cluster_summary")
            with conn.cursor() as cur:
                cur.executemany(
                    f"INSERT INTO {schema}.customer_cluster_summary (model_run_id, cluster, label, customers, share_pct, avg_recency_days, "
                    "avg_orders, avg_revenue, revenue_share_pct) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    [
                        (run_id, s["cluster"], s["label"], s["customers"], s["share_pct"], s["avg_recency_days"], s["avg_orders"], s["avg_revenue"], s["revenue_share_pct"])
                        for s in clus["summary"]
                    ],
                )
            for model, algo, params, metrics in (
                ("churn", "logistic_regression", {"seed": SEED, "features": list(FEATURES), "bands": list(BAND_EDGES), "score_model": "refit_all_labelled"}, churn["metrics"]),
                ("cluster", "kmeans", {"seed": SEED, "k_range": [K_RANGE.start, K_RANGE.stop - 1], "features": ["recency_days", "orders", "revenue"]},
                 {"k": clus["k"], "silhouette": clus["silhouette"], "as_of": clus["as_of"].isoformat(),
                  "silhouette_by_k": clus["silhouette_by_k"]}),
            ):
                conn.execute(
                    "INSERT INTO ops.model_runs (run_id, model, algorithm, params, metrics) VALUES (%s, %s, %s, %s, %s) "
                    "ON CONFLICT (run_id, model) DO UPDATE SET trained_at = now(), algorithm = EXCLUDED.algorithm, "
                    "params = EXCLUDED.params, metrics = EXCLUDED.metrics",
                    (run_id, model, algo, Jsonb(params), Jsonb(metrics)),
                )
    m = churn["metrics"]
    return {"churn_auc": m["auc"], "churn_scored": m["scored_customers"], "clusters_k": clus["k"], "silhouette": clus["silhouette"]}

"""Tes unit model ML dengan data sintetis (tanpa DB): determinisme, pemisahan menurut waktu, label klaster."""

from datetime import date, timedelta

import numpy as np
import pytest

from retail_pipeline import ml_models as ml


def _features(seed: int = 1, n_snaps: int = 10, per: int = 120) -> ml.Features:
    """Potret bulanan sintetis: recency tinggi => churn lebih mungkin (sinyal nyata agar AUC > 0,5)."""
    rng = np.random.default_rng(seed)
    snaps, scoring, cid, x, y = [], [], [], [], []
    start = date(2010, 6, 30)
    for s in range(n_snaps + 1):
        d = start + timedelta(days=30 * s)
        is_sc = s == n_snaps
        for c in range(per):
            rec = rng.integers(1, 300)
            orders = rng.integers(1, 20)
            row = [rec, rng.integers(rec, 600), orders, orders * rng.uniform(20, 80), rng.integers(0, 4), rng.uniform(0, 300), rng.uniform(5, 90)]
            snaps.append(d)
            scoring.append(is_sc)
            cid.append(c)
            x.append(row)
            y.append(np.nan if is_sc else float(rng.uniform() < 1 / (1 + np.exp(-(rec - 150) / 40))))
    return ml.Features(snaps, np.array(scoring), np.array(cid), np.log1p(np.array(x, dtype=float)), np.array(y))


def test_band_edges():
    assert [ml.band_of(p) for p in (0.0, 0.39, 0.4, 0.69, 0.7, 1.0)] == ["LOW", "LOW", "MEDIUM", "MEDIUM", "HIGH", "HIGH"]


def test_churn_split_is_temporal_and_purged():
    r = ml.train_churn(_features())
    m = r["metrics"]
    assert date.fromisoformat(m["train_until"]) + timedelta(days=ml.HORIZON_DAYS) <= date.fromisoformat(m["test_from"])
    assert m["auc"] > 0.6 and 0 < m["base_rate"] < 1
    assert m["scored_customers"] == 120 == len(r["scores"])
    assert all(0 <= p <= 1 for _, p in r["scores"])


def test_churn_deterministic():
    a, b = ml.train_churn(_features()), ml.train_churn(_features())
    assert a["metrics"] == b["metrics"] and a["scores"] == b["scores"]


def test_churn_rejects_too_few_snapshots():
    with pytest.raises(ValueError):
        ml.train_churn(_features(n_snaps=3))


def test_assign_labels_rules_and_uniqueness_of_special_roles():
    means = np.array([[10, 12, 9000], [200, 3, 300], [15, 2, 150], [20, 8, 1200], [60, 4, 400]])  # recency, orders, revenue
    labels = ml.assign_labels(means)
    assert labels[1] == "dormant" and labels[0] == "high_value"
    assert labels[3] == "loyal" and labels[2] == "new" and labels[4] == "occasional"
    # banyak order tetapi recency >= separuh dormant => at_risk, bukan loyal
    assert ml.assign_labels(np.array([[300, 1, 100], [200, 9, 2000], [20, 15, 9000]])) == ["dormant", "at_risk", "high_value"]


def test_cluster_summary_consistency_and_determinism():
    f = _features()
    a, b = ml.cluster_customers(f), ml.cluster_customers(f)
    assert a == b
    s = a["summary"]
    assert a["k"] == len(s) and sum(c["customers"] for c in s) == 120
    assert abs(sum(c["revenue_share_pct"] for c in s) - 100) < 0.2
    assert [c["revenue_share_pct"] for c in s] == sorted((c["revenue_share_pct"] for c in s), reverse=True)
    assert -1 <= a["silhouette"] <= 1


def test_churn_evidence_is_consistent_with_metrics():
    m = ml.train_churn(_features())["metrics"]
    roc = m["roc"]
    assert len(roc) == ml.ROC_POINTS
    assert roc[0] == {"fpr": 0.0, "tpr": 0.0} and roc[-1]["fpr"] == 1.0 and roc[-1]["tpr"] == 1.0
    assert all(a["tpr"] <= b["tpr"] + 1e-9 for a, b in zip(roc, roc[1:]))  # kurva ROC tidak pernah turun
    c = m["confusion"]
    assert c["tp"] + c["fp"] + c["tn"] + c["fn"] == m["test_rows"]
    assert m["precision"] == pytest.approx(c["tp"] / (c["tp"] + c["fp"]), abs=1e-6)
    assert m["recall"] == pytest.approx(c["tp"] / (c["tp"] + c["fn"]), abs=1e-6)
    assert m["base_rate"] == pytest.approx((c["tp"] + c["fn"]) / m["test_rows"], abs=1e-6)
    cal = m["calibration"]
    assert sum(b["count"] for b in cal) == m["test_rows"]
    assert all(b["lower"] <= b["predicted"] <= b["upper"] and 0 <= b["actual"] <= 1 for b in cal)
    assert [w["feature"] for w in m["feature_weights"]] == list(ml.FEATURES)


def test_cluster_reports_silhouette_for_every_k_and_picks_the_best():
    out = ml.cluster_customers(_features())
    by_k = out["silhouette_by_k"]
    assert [r["k"] for r in by_k] == list(ml.K_RANGE)
    best = max(by_k, key=lambda r: r["silhouette"])
    assert out["k"] == best["k"] and out["silhouette"] == best["silhouette"]


def test_evidence_size_does_not_grow_with_customers():
    """Bukti hanya agregat: ukurannya tetap, tidak per pelanggan (tidak mungkin memuat Customer ID per baris)."""
    small = ml.train_churn(_features(per=60))["metrics"]
    large = ml.train_churn(_features(per=240))["metrics"]
    for m in (small, large):
        assert len(m["roc"]) == ml.ROC_POINTS
        assert len(m["calibration"]) <= ml.CALIBRATION_BINS
        assert set(m["confusion"]) == {"tp", "fp", "tn", "fn"}
        assert len(m["feature_weights"]) == len(ml.FEATURES)

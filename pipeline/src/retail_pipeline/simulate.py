"""Simulasi kegagalan dengan alert Discord sungguhan (PLAN bagian 14.4, `make simulate`).

Pipeline dijalankan utuh (`run.run_all`) di SANDBOX terpisah: database `*_sim` dan bucket `*-sim`. Modul ini menolak
jalan bila POSTGRES_DSN/POSTGRES_DB/MINIO_BUCKET bukan sandbox, jadi data hidup tidak pernah tersentuh. CSV skenario
dibangkitkan dari CSV asli ke data/sim/ (CSV asli hanya dibaca). Judul Discord diberi awalan `[SIM] ` oleh Makefile.

Urutan skenario (tiap skenario bergantung pada keadaan yang ditinggalkan skenario sebelumnya):

1. baseline       ingest_date 2011-12-09, CSV asli          -> SUCCESS, 1067371 = 776579 + 290792, hijau
2. changed_file   ingest_date 2011-12-09, CSV lain          -> ingest_bronze gagal (bronze immutable), merah
3. gold_sabotage  ingest_date 2011-12-09, CSV asli, gold_next dirusak +1 sebelum reconcile -> reconcile gagal, merah
4. dirty_rows     ingest_date 2011-12-10, CSV + baris kotor -> SUCCESS, quarantine naik tepat per alasan, hijau
5. out_of_range   ingest_date 2011-12-11, CSV + baris 2013  -> validate_silver gagal, merah

out_of_range sengaja terakhir: bronze tanggal itu tetap tersimpan (bronze immutable dan bukan gerbang), sehingga
snapshot bronze terbaru tidak lagi sama dengan silver hidup; run sesudahnya untuk tanggal lebih lama akan gagal di
tes rekonsiliasi bronze. Setiap skenario gagal juga memeriksa bahwa data hidup (silver.sales, Parquet silver/quarantine
di MinIO, gold) identik sebelum dan sesudahnya.

Pemakaian: `python -m retail_pipeline.simulate reset` lalu (sesudah `make db-init` ke sandbox) `... simulate run`.
"""

import csv
import hashlib
import json
import logging
import os
import shutil
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import httpx
import psycopg
import yaml
from botocore.exceptions import ClientError
from psycopg.conninfo import conninfo_to_dict

from retail_pipeline import notifier, run, storage
from retail_pipeline.config import GOLD_STAGING_SCHEMA, QUARANTINE_PREFIX, SILVER_PREFIX, Settings

log = logging.getLogger(__name__)
SIM_DIR = run.REPO_ROOT / "data" / "sim"
SANDBOX_SCHEMAS = ("bronze", "silver", "gold", GOLD_STAGING_SCHEMA, "gold_prev", "ops")

# Baris sisipan skenario dirty_rows: tiap alasan punya jumlah berbeda supaya selisih per alasan terbukti tepat.
# Semua tanggal di dalam cakupan data, Customer ID dan negara diambil dari baris valid, jadi tiap baris hanya cocok
# dengan alasan yang dimaksud (alasan pertama yang cocok, urutan clean.REASONS).
DIRTY_COUNTS = {
    "unparseable_row": 1,
    "cancelled_invoice": 2,
    "non_positive_quantity": 3,
    "missing_customer_id": 4,
    "duplicate_row": 2,
    "non_positive_price": 3,
    "non_product_code": 1,
}
OUT_OF_RANGE_ROWS = 2

# Angka baseline yang sudah terbukti pada data asli (CLAUDE.md, PLAN 14.4).
BASELINE = {"bronze": 1067371, "silver": 776579, "quarantine": 290792, "revenue": Decimal("17068582.72")}


# --------------------------------------------------------------------------- pembangkit skenario (white-box teruji)


def _row(invoice: str, stock: str, desc: str, qty: str, ts: str, price: str, cust: str, country: str = "United Kingdom") -> list[str]:
    return [invoice, stock, desc, qty, ts, price, cust, country]


def dirty_rows(template: list[str]) -> list[list[str]]:
    """Baris kotor per alasan. `template` = satu baris valid dari CSV asli (disalin persis untuk duplicate_row)."""
    ts, cust = "2010-06-15 10:00:00", template[6]
    makers: dict[str, Callable[[int], list[str]]] = {
        "unparseable_row": lambda i: _row(f"5900{i:02d}", "85048", f"SIM UNPARSEABLE {i}", "abc", ts, "1.00", cust),
        "cancelled_invoice": lambda i: _row(f"C5901{i:02d}", "85048", f"SIM CANCELLED {i}", "-1", ts, "1.00", cust),
        "non_positive_quantity": lambda i: _row(f"5902{i:02d}", "85048", f"SIM NEG QTY {i}", "-5", ts, "1.00", cust),
        "missing_customer_id": lambda i: _row(f"5903{i:02d}", "85048", f"SIM NO CUSTOMER {i}", "2", ts, "1.00", ""),
        "duplicate_row": lambda i: list(template),
        "non_positive_price": lambda i: _row(f"5905{i:02d}", "85048", f"SIM ZERO PRICE {i}", "2", ts, "0", cust),
        "non_product_code": lambda i: _row(f"5906{i:02d}", "POST", f"SIM POSTAGE {i}", "1", ts, "18.00", cust),
    }
    return [makers[reason](i) for reason, n in DIRTY_COUNTS.items() for i in range(n)]


def out_of_range_rows(template: list[str]) -> list[list[str]]:
    """Baris valid (lolos clean) tetapi bertanggal 2013, di luar cakupan data: kontrak silver_sales harus menolaknya."""
    return [
        _row(f"5907{i:02d}", "85048", f"SIM 2013 {i}", "3", "2013-01-15 10:00:00", "2.50", template[6], template[7])
        for i in range(OUT_OF_RANGE_ROWS)
    ]


def _first_data_row(source: Path) -> list[str]:
    with source.open(newline="") as fh:
        reader = csv.reader(fh)
        next(reader)
        return next(reader)


def write_variant(source: Path, dest: Path, rows: list[list[str]]) -> Path:
    """dest = salinan byte-persis source + baris tambahan (format seperti scripts/convert_xlsx.py). source tidak diubah."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    shutil.copyfile(source, tmp)
    with tmp.open("rb+") as fh:
        fh.seek(0, os.SEEK_END)
        if fh.tell() > 0:
            fh.seek(-1, os.SEEK_END)
            needs_newline = fh.read(1) != b"\n"
        else:
            needs_newline = False
    with tmp.open("a", newline="") as fh:
        if needs_newline:
            fh.write("\n")
        csv.writer(fh, quoting=csv.QUOTE_MINIMAL, lineterminator="\n").writerows(rows)
    tmp.replace(dest)
    return dest


def generate(source: Path, out_dir: Path = SIM_DIR) -> dict[str, Path]:
    """Bangkitkan CSV skenario. Mengembalikan path per skenario (baseline dan gold_sabotage memakai CSV asli)."""
    template = _first_data_row(source)
    dirty = write_variant(source, out_dir / "dirty_rows.csv", dirty_rows(template))
    oor = write_variant(source, out_dir / "out_of_range.csv", out_of_range_rows(template))
    return {"baseline": source, "changed_file": dirty, "gold_sabotage": source, "dirty_rows": dirty, "out_of_range": oor}


# --------------------------------------------------------------------------- sandbox


def assert_sandbox() -> None:
    """Tolak jalan bila koneksi bukan sandbox: database harus berakhiran _sim, bucket berakhiran -sim."""
    s = Settings.from_env()
    db = conninfo_to_dict(s.postgres_dsn).get("dbname", "")
    problems = []
    if not db.endswith("_sim"):
        problems.append(f"database POSTGRES_DSN '{db}' bukan sandbox (*_sim)")
    if not os.environ.get("POSTGRES_DB", "").endswith("_sim"):
        problems.append("POSTGRES_DB (dipakai dbt) bukan sandbox (*_sim)")
    if not s.minio_bucket.endswith("-sim"):
        problems.append(f"bucket '{s.minio_bucket}' bukan sandbox (*-sim)")
    if problems:
        raise SystemExit("simulasi ditolak: " + "; ".join(problems))


def ensure_bucket() -> None:
    s3, bucket = storage.get_s3(), Settings.from_env().minio_bucket
    try:
        s3.head_bucket(Bucket=bucket)
    except ClientError:
        s3.create_bucket(Bucket=bucket)


def reset() -> None:
    """Kosongkan bucket sandbox dan buang schema sandbox; schema dibuat ulang oleh `make db-init` sesudahnya."""
    assert_sandbox()
    ensure_bucket()
    keys = storage.list_keys("")
    for key in keys:
        storage.delete_key(key)
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        for schema in SANDBOX_SCHEMAS:
            conn.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
    print(f"sandbox direset: {len(keys)} objek dihapus, schema {', '.join(SANDBOX_SCHEMAS)} dibuang")


# --------------------------------------------------------------------------- pengamatan


def _lake_digest() -> str:
    """Digest (key, etag) semua objek hidup silver/ dan quarantine/: berubah bila satu objek saja berubah."""
    s3, bucket = storage.get_s3(), Settings.from_env().minio_bucket
    items = []
    for prefix in (SILVER_PREFIX + "/", QUARANTINE_PREFIX + "/"):
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
            items.extend(f"{o['Key']}={o['ETag']}" for o in page.get("Contents", []))
    return hashlib.sha256("\n".join(sorted(items)).encode()).hexdigest()[:16]


def snapshot() -> dict:
    """Keadaan data HIDUP yang dibaca pengguna: silver.sales, Parquet hidup di MinIO, dan gold."""
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        silver_rows, quarantine_rows = conn.execute(
            "SELECT (SELECT count(*) FROM silver.sales), (SELECT count(*) FROM silver.quarantine)"
        ).fetchone()
        fact_rows, revenue = conn.execute("SELECT count(*), coalesce(sum(revenue), 0) FROM gold.fact_sales").fetchone()
        (daily_md5,) = conn.execute(
            "SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) FROM gold.daily_sales t"
        ).fetchone()
    return {
        "silver_rows": silver_rows,
        "quarantine_rows": quarantine_rows,
        "fact_rows": fact_rows,
        "revenue": str(revenue),
        "gold_daily_md5": daily_md5,
        "lake": _lake_digest(),
    }


def run_facts(run_id: str) -> dict:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        rows = conn.execute(
            "SELECT task, status, details FROM ops.pipeline_run_log WHERE run_id = %s ORDER BY started_at", (run_id,)
        ).fetchall()
        reasons = dict(conn.execute("SELECT reason, rows FROM ops.reject_reasons WHERE run_id = %s", (run_id,)).fetchall())
        failed_checks = [
            r[0]
            for r in conn.execute(
                "SELECT check_name FROM ops.dq_results WHERE run_id = %s AND status = 'FAIL' ORDER BY 1", (run_id,)
            )
        ]
        contract_failures = [
            (contract, [c.get("name") for c in (details or {}).get("failed", [])])
            for contract, details in conn.execute(
                "SELECT contract, details FROM ops.contract_results WHERE run_id = %s AND status <> 'PASSED'", (run_id,)
            )
        ]
    tasks = {task: (status, details) for task, status, details in rows}
    failed = [task for task, (status, _) in tasks.items() if status == "FAILED" and task != "run_all"]
    clean_status, clean_details = tasks.get("build_silver", (None, {}))
    clean_details = clean_details if clean_status == "SUCCESS" else {}
    return {
        "tasks": tasks,
        "failed_stage": failed[0] if failed else None,
        "clean": clean_details,
        "reasons": reasons,
        "failed_checks": failed_checks,
        "contract_failures": contract_failures,
    }


def fetch_discord(message_id: str | None) -> dict | None:
    """Baca balik pesan yang dikirim (GET webhook/messages/<id>). URL webhook tidak pernah dicetak."""
    url = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
    if not message_id or not url:
        return None
    try:
        resp = httpx.get(f"{url}/messages/{message_id}", timeout=10)
        resp.raise_for_status()
        return resp.json()
    except httpx.HTTPError as exc:
        log.warning("pesan Discord tidak bisa dibaca balik: %s", type(exc).__name__)
        return None


# --------------------------------------------------------------------------- skenario


@dataclass
class Scenario:
    name: str
    ingest_date: str
    status: str  # SUCCESS / FAILED
    failed_stage: str | None
    level: str  # level alert Discord yang diharapkan
    sabotage: bool = False


SCENARIOS = (
    Scenario("baseline", "2011-12-09", "SUCCESS", None, "INFO"),
    Scenario("changed_file", "2011-12-09", "FAILED", "ingest_bronze", "ERROR"),
    Scenario("gold_sabotage", "2011-12-09", "FAILED", "reconcile", "ERROR", sabotage=True),
    Scenario("dirty_rows", "2011-12-10", "SUCCESS", None, "INFO"),
    Scenario("out_of_range", "2011-12-11", "FAILED", "validate_silver", "ERROR"),
)


# Teks yang harus muncul di pesan Discord (field Penyebab atau deskripsi) untuk tiap skenario gagal.
EXPECTED_CAUSE = {
    "changed_file": "bronze/ immutable",
    "gold_sabotage": "gold_daily_sales_revenue",
    "out_of_range": "invoice_ts harus dalam cakupan data",
}


@dataclass
class Result:
    scenario: str
    run_id: str
    checks: list[tuple[str, bool, str]] = field(default_factory=list)

    def check(self, label: str, ok: bool, detail: object = "") -> None:
        self.checks.append((label, bool(ok), str(detail)))

    @property
    def passed(self) -> bool:
        return all(ok for _, ok, _ in self.checks)


def coverage_rule_description() -> str:
    """Deskripsi aturan invoice_ts_in_coverage di kontrak silver_sales (begitulah datacontract-cli menamai ceknya)."""
    contract = yaml.safe_load((run.REPO_ROOT / "contracts" / "silver_sales.odcs.yaml").read_text())
    rules = [q for table in contract["schema"] for q in table.get("quality", []) if q.get("name") == "invoice_ts_in_coverage"]
    return rules[0]["description"]


def sabotage_gold_next(conn: psycopg.Connection) -> None:
    """White-box: tambah £1 pada satu hari di kandidat gold_next.daily_sales, seperti bug transformasi diam-diam."""
    conn.execute(
        f"UPDATE {GOLD_STAGING_SCHEMA}.daily_sales SET revenue = revenue + 1 "
        f"WHERE sales_date = (SELECT min(sales_date) FROM {GOLD_STAGING_SCHEMA}.daily_sales)"
    )


def _stages(sabotage: bool):
    if not sabotage:
        return run.STAGES

    def reconcile_after_sabotage(ingest_date: str, run_id: str) -> dict:
        with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
            sabotage_gold_next(conn)
        return run.stage_reconcile(ingest_date, run_id)

    return tuple((name, reconcile_after_sabotage if name == "reconcile" else fn) for name, fn in run.STAGES)


def run_scenario(sc: Scenario, csv_path: Path, baseline_reasons: dict) -> Result:
    run_id = f"sim-{sc.name}-{datetime.now(UTC):%Y%m%dT%H%M%S}"
    res = Result(sc.name, run_id)
    before = snapshot() if sc.name != "baseline" else None
    os.environ["RETAIL_CSV_PATH"] = str(csv_path)
    notifier.last_message_id = None
    original = run.STAGES
    run.STAGES = _stages(sc.sabotage)
    try:
        status = run.run_all(sc.ingest_date, run_id)
    finally:
        run.STAGES = original
    message_id = notifier.last_message_id
    after = snapshot()
    facts = run_facts(run_id)

    res.check("status run", status == sc.status, status)
    res.check("tahap gagal", facts["failed_stage"] == sc.failed_stage, facts["failed_stage"] or "-")
    if sc.status == "FAILED":
        res.check("data hidup tidak berubah", before == after, "sama" if before == after else f"{before} -> {after}")
    clean = facts["clean"]
    if sc.name == "baseline":
        got = (clean.get("bronze"), clean.get("silver"), clean.get("quarantine"))
        want = (BASELINE["bronze"], BASELINE["silver"], BASELINE["quarantine"])
        res.check("bronze = silver + quarantine", got == want, f"{got[0]} = {got[1]} + {got[2]}")
        res.check(
            "gold.fact_sales", (after["fact_rows"], Decimal(after["revenue"])) == (BASELINE["silver"], BASELINE["revenue"]),
            f"{after['fact_rows']} baris / {after['revenue']}",
        )
    if sc.name == "dirty_rows":
        injected = sum(DIRTY_COUNTS.values())
        diff = {r: facts["reasons"].get(r, 0) - baseline_reasons.get(r, 0) for r in set(facts["reasons"]) | set(baseline_reasons)}
        diff = {r: n for r, n in sorted(diff.items()) if n}
        res.check("quarantine naik tepat per alasan", diff == dict(sorted(DIRTY_COUNTS.items())), diff)
        got = (clean.get("bronze"), clean.get("silver"), clean.get("quarantine"))
        want = (BASELINE["bronze"] + injected, BASELINE["silver"], BASELINE["quarantine"] + injected)
        res.check("bronze = silver + quarantine", got == want, f"{got[0]} = {got[1]} + {got[2]}")
        res.check("silver dan gold tetap", (after["silver_rows"], Decimal(after["revenue"])) == (BASELINE["silver"], BASELINE["revenue"]),
                  f"{after['silver_rows']} baris / {after['revenue']}")
    if sc.name == "gold_sabotage":
        revenue_checks = [c for c in facts["failed_checks"] if "revenue" in c]
        res.check("cek revenue gagal", bool(revenue_checks), ", ".join(facts["failed_checks"]) or "-")
    if sc.name == "out_of_range":
        # datacontract-cli mencatat nama cek kualitas sebagai deskripsi aturannya, jadi dicocokkan lewat kontraknya.
        failed = [(contract, sorted(map(str, names))) for contract, names in facts["contract_failures"]]
        want = [("silver_sales", [coverage_rule_description()])]
        res.check("hanya invoice_ts_in_coverage yang gagal", failed == want, failed)

    msg = fetch_discord(message_id)
    embed = (msg or {}).get("embeds", [{}])[0]
    title = embed.get("title", "")
    prefix = os.environ.get("ALERT_TITLE_PREFIX", "")
    res.check("Discord terkirim dan terbaca balik", msg is not None, f"id {message_id}" if message_id else "tidak ada id pesan")
    res.check("Discord judul", title.startswith(f"{prefix}[{sc.level}]"), title or "-")
    res.check("Discord warna", embed.get("color") == notifier.COLORS[sc.level], f"{embed.get('color')} (harap {notifier.COLORS[sc.level]})")
    fields = {f.get("name"): f.get("value", "") for f in embed.get("fields", [])}
    description = embed.get("description", "")
    if sc.status == "FAILED":
        cause = fields.get("Penyebab", "")
        res.check("Discord menyebut penyebab", cause.startswith("StageFailed:") and EXPECTED_CAUSE[sc.name] in cause + description,
                  cause or "-")
        res.check("Discord menjelaskan arti, dampak, tindakan", all(fields.get(k) for k in ("Arti", "Dampak", "Tindakan")),
                  fields.get("Dampak", "-"))
    else:
        res.check("Discord menjelaskan kenapa sukses", "Kenapa sukses" in description and "per alasan" in description,
                  description.split("\n")[0][:160] or "-")
    res.facts = facts  # type: ignore[attr-defined]
    return res


def simulate() -> int:
    assert_sandbox()
    if os.environ.get("ALERT_CHANNEL", "discord") != "discord" or not os.environ.get("DISCORD_WEBHOOK_URL", "").strip():
        raise SystemExit("simulasi butuh ALERT_CHANNEL=discord dan DISCORD_WEBHOOK_URL di .env")
    paths = generate(run._csv_path())
    results: list[Result] = []
    baseline_reasons: dict = {}
    for sc in SCENARIOS:
        print(f"\n=== {sc.name} (ingest_date {sc.ingest_date}) ===", flush=True)
        res = run_scenario(sc, paths[sc.name], baseline_reasons)
        if sc.name == "baseline":
            baseline_reasons = res.facts["reasons"]  # type: ignore[attr-defined]
        for label, ok, detail in res.checks:
            print(f"  [{'PASS' if ok else 'FAIL'}] {label}: {detail}", flush=True)
        results.append(res)

    print("\n=== Ringkasan simulasi ===")
    for res in results:
        print(f"  {'PASS' if res.passed else 'FAIL'}  {res.scenario:<14} {res.run_id}")
    report = [{"scenario": r.scenario, "run_id": r.run_id, "passed": r.passed, "checks": r.checks} for r in results]
    (SIM_DIR / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))
    ok = all(r.passed for r in results)
    print(f"\n{sum(r.passed for r in results)} dari {len(results)} skenario sesuai harapan; laporan: data/sim/report.json")
    return 0 if ok else 1


def main() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    cmd = sys.argv[1] if len(sys.argv) > 1 else "run"
    if cmd == "reset":
        reset()
    elif cmd == "generate":
        print({k: str(v) for k, v in generate(run._csv_path()).items()})
    elif cmd == "run":
        sys.exit(simulate())
    else:
        raise SystemExit("pemakaian: python -m retail_pipeline.simulate [reset|generate|run]")


if __name__ == "__main__":
    main()

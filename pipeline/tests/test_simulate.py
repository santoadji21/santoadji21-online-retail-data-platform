"""White-box: pembangkit skenario simulasi (PLAN 14.4) dan pagar sandbox. Tanpa MinIO, Postgres, atau Discord."""

import hashlib

import polars as pl
import pytest

from retail_pipeline import clean, simulate

HEADER = "Invoice,StockCode,Description,Quantity,InvoiceDate,Price,Customer ID,Country\n"
VALID = [
    "489434,85048,15CM CHRISTMAS GLASS BALL 20 LIGHTS,12,2009-12-01 07:45:00,6.95,13085,United Kingdom\n",
    '489435,22350,"CAT BOWL, LARGE",6,2010-03-02 09:00:00,2.10,12682,France\n',
    "489436,21232,STRAWBERRY CERAMIC TRINKET BOX,24,2011-05-03 11:30:00,1.25,14911,EIRE\n",
]


@pytest.fixture
def source(tmp_path):
    path = tmp_path / "online_retail_II.csv"
    path.write_text(HEADER + "".join(VALID))
    return path


def _read(path):
    return pl.read_csv(path, infer_schema=False)


def _sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_generate_never_modifies_source_and_appends_only(source, tmp_path):
    digest, original = _sha(source), source.read_bytes()
    paths = simulate.generate(source, tmp_path / "sim")
    assert _sha(source) == digest
    assert paths["baseline"] == source and paths["gold_sabotage"] == source
    for name in ("dirty_rows", "out_of_range"):
        assert paths[name].read_bytes().startswith(original)  # salinan byte-persis + baris tambahan
    assert paths["changed_file"].read_bytes() != original  # hash berbeda untuk ingest_date yang sama


def test_dirty_rows_add_exact_rejects_per_reason(source, tmp_path):
    paths = simulate.generate(source, tmp_path / "sim")
    base_silver, base_q = clean.clean_frame(_read(source))
    silver, quarantine = clean.clean_frame(_read(paths["dirty_rows"]))
    assert base_q.height == 0
    assert silver.height == base_silver.height  # tidak ada baris sisipan yang lolos
    got = {r["reject_reason"]: r["n"] for r in quarantine.group_by("reject_reason").len("n").to_dicts()}
    assert got == simulate.DIRTY_COUNTS
    assert set(simulate.DIRTY_COUNTS) == set(clean.REASONS)  # semua alasan penolakan diuji


def test_out_of_range_rows_pass_clean_but_fall_outside_coverage(source, tmp_path):
    paths = simulate.generate(source, tmp_path / "sim")
    silver, quarantine = clean.clean_frame(_read(paths["out_of_range"]))
    assert quarantine.height == 0
    late = silver.filter(pl.col("invoice_ts").dt.year() == 2013)
    assert late.height == simulate.OUT_OF_RANGE_ROWS  # lolos clean, jadi hanya kontrak silver yang bisa menolaknya


def test_write_variant_adds_missing_final_newline(tmp_path):
    src = tmp_path / "src.csv"
    src.write_text(HEADER + VALID[0].rstrip("\n"))
    out = simulate.write_variant(src, tmp_path / "out.csv", [["1", "A", "B", "1", "2010-01-01 00:00:00", "1", "1", "X"]])
    assert _read(out).height == 2


@pytest.mark.parametrize(
    ("env", "message"),
    [
        ({"POSTGRES_DSN": "postgresql://u:p@localhost:5432/retail", "POSTGRES_DB": "retail_sim", "MINIO_BUCKET": "retail-lake-sim"}, "database"),
        ({"POSTGRES_DSN": "postgresql://u:p@localhost:5432/retail_sim", "POSTGRES_DB": "retail", "MINIO_BUCKET": "retail-lake-sim"}, "POSTGRES_DB"),
        ({"POSTGRES_DSN": "postgresql://u:p@localhost:5432/retail_sim", "POSTGRES_DB": "retail_sim", "MINIO_BUCKET": "retail-lake"}, "bucket"),
    ],
)
def test_sandbox_guard_refuses_live_targets(monkeypatch, env, message):
    monkeypatch.setenv("MINIO_ENDPOINT", "http://localhost:9000")
    monkeypatch.setenv("MINIO_ACCESS_KEY", "x")
    monkeypatch.setenv("MINIO_SECRET_KEY", "y")
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    with pytest.raises(SystemExit, match=message):
        simulate.assert_sandbox()


def test_sandbox_guard_accepts_sandbox(monkeypatch):
    monkeypatch.setenv("MINIO_ENDPOINT", "http://localhost:9000")
    monkeypatch.setenv("MINIO_ACCESS_KEY", "x")
    monkeypatch.setenv("MINIO_SECRET_KEY", "y")
    monkeypatch.setenv("POSTGRES_DSN", "postgresql://u:p@localhost:5432/retail_sim")
    monkeypatch.setenv("POSTGRES_DB", "retail_sim")
    monkeypatch.setenv("MINIO_BUCKET", "retail-lake-sim")
    simulate.assert_sandbox()


def test_scenario_order_keeps_out_of_range_last():
    names = [s.name for s in simulate.SCENARIOS]
    assert names[0] == "baseline" and names[-1] == "out_of_range"
    assert {s.name for s in simulate.SCENARIOS if s.status == "FAILED"} == {"changed_file", "gold_sabotage", "out_of_range"}


def test_coverage_rule_description_comes_from_contract():
    assert simulate.coverage_rule_description().startswith("invoice_ts harus dalam cakupan data")


def test_every_failing_scenario_has_an_expected_cause():
    failing = {s.name for s in simulate.SCENARIOS if s.status == "FAILED"}
    assert set(simulate.EXPECTED_CAUSE) == failing

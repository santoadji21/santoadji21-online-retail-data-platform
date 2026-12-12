"""Tes write-audit-publish (PLAN 14.2): publish silver di lake dan salinan kontrak untuk staging.

Unit dengan storage palsu; tes integrasi swap gold ada di test_publish_gold (butuh Postgres).
"""

import re
import uuid
from pathlib import Path

import psycopg
import pytest

from retail_pipeline import contracts, publish, run, storage
from retail_pipeline.config import Settings

REPO = Path(__file__).resolve().parents[2]


class FakeStore:
    def __init__(self, objects):
        self.objects = dict(objects)

    def list_keys(self, prefix):
        return sorted(k for k in self.objects if k.startswith(prefix))

    def copy_key(self, src, dst):
        self.objects[dst] = self.objects[src]

    def delete_key(self, key):
        del self.objects[key]

    def object_size(self, key):
        return len(self.objects[key])


@pytest.fixture
def fake(monkeypatch):
    def make(objects):
        f = FakeStore(objects)
        for name in ("list_keys", "copy_key", "delete_key", "object_size"):
            monkeypatch.setattr(storage, name, getattr(f, name))
        return f

    return make


def test_publish_lake_replaces_live_with_staging(fake):
    f = fake(
        {
            "silver_next/sales/year=2011/month=01/part.parquet": b"new-jan",
            "silver_next/sales/year=2011/month=02/part.parquet": b"new-feb",
            "silver/sales/year=2011/month=01/part.parquet": b"old-jan",
            "silver/sales/year=2010/month=12/part.parquet": b"old-dec",  # tidak ada lagi di staging
            "silverx/other": b"jangan disentuh",
        }
    )
    assert publish.publish_lake("silver_next/sales", "silver/sales") == {"objects": 2, "removed": 1}
    assert f.objects == {
        "silver/sales/year=2011/month=01/part.parquet": b"new-jan",
        "silver/sales/year=2011/month=02/part.parquet": b"new-feb",
        "silverx/other": b"jangan disentuh",
    }


def test_publish_lake_refuses_empty_staging_and_keeps_live(fake):
    f = fake({"silver/sales/year=2011/month=01/part.parquet": b"live"})
    with pytest.raises(ValueError, match="kosong"):
        publish.publish_lake("silver_next/sales", "silver/sales")
    assert f.objects == {"silver/sales/year=2011/month=01/part.parquet": b"live"}


def test_publish_lake_is_idempotent_when_rerun_after_success(fake):
    f = fake({"silver_next/sales/year=2011/month=01/part.parquet": b"jan"})
    publish.publish_lake("silver_next/sales", "silver/sales")
    snapshot = dict(f.objects)
    # Run ulang tanpa staging baru: gagal jelas, data hidup tetap.
    with pytest.raises(ValueError):
        publish.publish_lake("silver_next/sales", "silver/sales")
    assert f.objects == snapshot


def _staged_text(monkeypatch, contract: str, replacements) -> str:
    seen = {}

    def fake_validate(path, run_id):
        seen["text"] = Path(path).read_text()
        seen["name"] = Path(path).name
        return True

    monkeypatch.setattr(contracts, "validate", fake_validate)
    assert contracts.validate_staging(REPO / "contracts" / contract, "rid", replacements) is True
    assert seen["name"] == contract  # nama berkas (dan isi meta) tetap: hasil tercatat atas nama kontrak asli
    return seen["text"]


def test_silver_contract_points_to_staging_location(monkeypatch):
    text = _staged_text(
        monkeypatch, "silver_sales.odcs.yaml", [(r"/silver/sales/", "/silver_next/sales/")]
    )
    assert "s3://${MINIO_BUCKET}/silver_next/sales/*/*/*.parquet" in text
    assert "/silver/sales/" not in text
    original = (REPO / "contracts" / "silver_sales.odcs.yaml").read_text()
    assert "/silver/sales/" in original  # berkas kontrak di repo tidak berubah


def test_gold_contract_points_to_gold_next(monkeypatch):
    text = _staged_text(
        monkeypatch,
        "gold_dim_customer.odcs.yaml",
        [(r"(?m)^(\s*schema:\s*)gold\s*$", r"\g<1>gold_next"), (r"\bgold\.", "gold_next.")],
    )
    assert re.search(r"(?m)^\s*schema: gold_next$", text)
    assert "FROM gold_next.dim_customer" in text
    assert not re.search(r"\bgold\.", text) and "id: gold_dim_customer" in text


def test_pipeline_order_publishes_after_all_gates():
    names = [n for n, _ in run.STAGES]
    assert names.index("publish_silver") == names.index("validate_silver") + 1
    assert names.index("publish_silver") < names.index("load_silver_to_pg")
    assert names[-1] == "publish_gold"
    for gate in ("build_gold", "score_customers", "validate_gold", "reconcile"):
        assert names.index(gate) < names.index("publish_gold")


# --- integrasi: swap schema gold di Postgres hidup, memakai schema uji terpisah ---
@pytest.mark.integration
def test_publish_gold_swaps_atomically_and_grants_readonly(monkeypatch):
    sfx = uuid.uuid4().hex[:8]
    live, staging, prev = f"test_gold_{sfx}", f"test_gold_next_{sfx}", f"test_gold_prev_{sfx}"
    monkeypatch.setattr(publish, "GOLD_SCHEMA", live)
    monkeypatch.setattr(publish, "GOLD_STAGING_SCHEMA", staging)
    monkeypatch.setattr(publish, "GOLD_PREVIOUS_SCHEMA", prev)
    dsn = Settings.from_env().postgres_dsn
    with psycopg.connect(dsn, autocommit=True) as c:
        c.execute(f"CREATE SCHEMA {live}")
        c.execute(f"CREATE TABLE {live}.t AS SELECT 'old'::text AS v")
        c.execute(f"CREATE SCHEMA {staging}")
        c.execute(f"CREATE TABLE {staging}.t AS SELECT 'new'::text AS v")
    try:
        assert publish.publish_gold(dsn) == {"tables": 1}
        with psycopg.connect(dsn) as c:
            assert c.execute(f"SELECT v FROM {live}.t").fetchone() == ("new",)
            names = {r[0] for r in c.execute("SELECT nspname FROM pg_namespace WHERE nspname LIKE %s", (f"test_gold%{sfx}",))}
            assert names == {live}  # staging menjadi hidup, schema lama dibuang
            has_bi = c.execute("SELECT 1 FROM pg_roles WHERE rolname = 'bi_readonly'").fetchone()
            if has_bi:
                assert c.execute("SELECT has_table_privilege('bi_readonly', %s, 'SELECT')", (f"{live}.t",)).fetchone() == (True,)
                # Tabel yang dibuat SESUDAH publish (mis. make dbt-build manual) juga harus terbaca: default privileges
                # ikut pindah bersama schema.
                c.execute(f"CREATE TABLE {live}.created_later AS SELECT 1 AS x")
                assert c.execute(
                    "SELECT has_table_privilege('bi_readonly', %s, 'SELECT')", (f"{live}.created_later",)
                ).fetchone() == (True,)
        # Tanpa staging: gagal jelas dan yang hidup tidak berubah.
        with pytest.raises(ValueError, match="tidak ada atau kosong"):
            publish.publish_gold(dsn)
        with psycopg.connect(dsn) as c:
            assert c.execute(f"SELECT v FROM {live}.t").fetchone() == ("new",)
    finally:
        with psycopg.connect(dsn, autocommit=True) as c:
            for schema in (live, staging, prev):
                c.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")

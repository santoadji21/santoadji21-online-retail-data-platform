"""Write-audit-publish (PLAN bagian 14.2): langkah *publish* untuk silver (MinIO) dan gold (Postgres).

Data baru selalu ditulis ke staging lebih dulu (silver_next/, quarantine_next/, schema gold_next) dan diperiksa di sana.
Modul ini hanya dipanggil sesudah semua gerbang lulus, dan menjadikan staging sebagai data hidup:

- publish_lake: staging -> prefix hidup di MinIO. Objek disalin, bulan hidup yang tidak ada di staging dihapus,
  jumlah dan ukuran objek diverifikasi, baru staging dihapus. MinIO tidak punya rename atomik; urutan ini membuat
  data hidup hanya berubah dari versi lulus ke versi lulus berikutnya, dan menjalankannya ulang aman (idempotent).
- publish_gold: schema gold_next ditukar menjadi gold dalam SATU transaksi Postgres, sehingga pembaca (API, MCP,
  dashboard) melihat gold lama atau gold baru, tidak pernah setengah jadi. Grant baca bi_readonly diberikan di
  transaksi yang sama karena hak akses terikat ke schema (OID), bukan namanya.
"""

import psycopg

from retail_pipeline import storage
from retail_pipeline.config import GOLD_SCHEMA, GOLD_STAGING_SCHEMA, Settings

GOLD_PREVIOUS_SCHEMA = "gold_prev"


def publish_lake(staging_prefix: str, live_prefix: str) -> dict:
    """Jadikan isi `staging_prefix` sebagai isi `live_prefix`. Staging kosong = galat (tidak ada yang divalidasi)."""
    staged = storage.list_keys(staging_prefix + "/")
    if not staged:
        raise ValueError(f"staging {staging_prefix}/ kosong: tidak ada yang bisa dipublikasikan")
    wanted = {live_prefix + key[len(staging_prefix) :]: key for key in staged}
    for live_key, staged_key in wanted.items():
        storage.copy_key(staged_key, live_key)
    removed = [k for k in storage.list_keys(live_prefix + "/") if k not in wanted]
    for key in removed:
        storage.delete_key(key)
    live = storage.list_keys(live_prefix + "/")
    if sorted(live) != sorted(wanted):
        raise ValueError(f"publish {live_prefix}/ tidak lengkap: {len(live)} objek, diharapkan {len(wanted)}")
    for live_key, staged_key in wanted.items():
        if storage.object_size(live_key) != storage.object_size(staged_key):
            raise ValueError(f"publish {live_prefix}/: ukuran {live_key} berbeda dengan staging")
    for key in staged:
        storage.delete_key(key)
    return {"objects": len(wanted), "removed": len(removed)}


def prepare_gold_staging(conn: psycopg.Connection) -> None:
    """Buat ulang schema gold_next kosong, plus tabel keluaran ML (bukan buatan dbt) dengan struktur sama seperti gold."""
    conn.execute(f"DROP SCHEMA IF EXISTS {GOLD_STAGING_SCHEMA} CASCADE")
    conn.execute(f"CREATE SCHEMA {GOLD_STAGING_SCHEMA}")
    for table in ("customer_churn_score", "customer_cluster_summary"):
        conn.execute(
            f"CREATE TABLE {GOLD_STAGING_SCHEMA}.{table} (LIKE {GOLD_SCHEMA}.{table} INCLUDING ALL)"
        )


def publish_gold(dsn: str | None = None) -> dict:
    """Tukar gold_next menjadi gold secara atomik; gold lama dibuang. Mengembalikan jumlah tabel yang dipublikasikan."""
    with psycopg.connect(dsn or Settings.from_env().postgres_dsn) as conn:
        with conn.transaction():
            conn.execute("SELECT pg_advisory_xact_lock(hashtext('publish_gold'))")
            (tables,) = conn.execute(
                "SELECT count(*) FROM information_schema.tables WHERE table_schema = %s", (GOLD_STAGING_SCHEMA,)
            ).fetchone()
            if not tables:
                raise ValueError(f"schema {GOLD_STAGING_SCHEMA} tidak ada atau kosong: tidak ada yang bisa dipublikasikan")
            # Role BI bisa belum dibuat (BI_DB_PASSWORD kosong): grant hanya bila role ada. Default privileges juga
            # dipasang di gold_next: hak itu terikat ke schema (OID), jadi tanpa ini tabel yang kelak dibuat langsung di
            # gold (mis. make dbt-build manual) tidak terbaca bi_readonly (teramati 2026-12-12: permission denied).
            conn.execute(
                f"""
                DO $$
                BEGIN
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bi_readonly') THEN
                        GRANT USAGE ON SCHEMA {GOLD_STAGING_SCHEMA} TO bi_readonly;
                        GRANT SELECT ON ALL TABLES IN SCHEMA {GOLD_STAGING_SCHEMA} TO bi_readonly;
                        ALTER DEFAULT PRIVILEGES IN SCHEMA {GOLD_STAGING_SCHEMA} GRANT SELECT ON TABLES TO bi_readonly;
                    END IF;
                END
                $$
                """
            )
            conn.execute(f"DROP SCHEMA IF EXISTS {GOLD_PREVIOUS_SCHEMA} CASCADE")
            conn.execute(f"ALTER SCHEMA {GOLD_SCHEMA} RENAME TO {GOLD_PREVIOUS_SCHEMA}")
            conn.execute(f"ALTER SCHEMA {GOLD_STAGING_SCHEMA} RENAME TO {GOLD_SCHEMA}")
            conn.execute(f"DROP SCHEMA {GOLD_PREVIOUS_SCHEMA} CASCADE")
    return {"tables": int(tables)}

import os
from dataclasses import dataclass

# Zona medallion di bucket MinIO (satu bucket, zona = prefix key). Lihat PLAN bagian 6.
BRONZE_PREFIX = "bronze/online_retail_ii"  # CSV sumber apa adanya, immutable, SHA-256 di _meta.json
SILVER_PREFIX = "silver/sales"  # Parquet bersih per bulan, divalidasi kontrak silver_sales
QUARANTINE_PREFIX = "quarantine/sales"  # baris yang ditolak tahap clean + reject_reason (bagian dari tier silver)
# Write-audit-publish (PLAN 14.2): build_silver menulis ke staging, publish_silver memindahkannya ke prefix hidup di atas
# hanya bila validate_silver lulus. Gold dibangun ke schema GOLD_STAGING_SCHEMA lalu ditukar menjadi GOLD_SCHEMA oleh publish_gold.
SILVER_STAGING_PREFIX = "silver_next/sales"
QUARANTINE_STAGING_PREFIX = "quarantine_next/sales"
GOLD_SCHEMA = "gold"
GOLD_STAGING_SCHEMA = "gold_next"


@dataclass(frozen=True)
class Settings:
    minio_endpoint: str
    minio_access_key: str
    minio_secret_key: str
    minio_bucket: str
    postgres_dsn: str

    @classmethod
    def from_env(cls) -> "Settings":
        env = os.environ
        return cls(
            minio_endpoint=env["MINIO_ENDPOINT"],
            minio_access_key=env["MINIO_ACCESS_KEY"],
            minio_secret_key=env["MINIO_SECRET_KEY"],
            minio_bucket=env.get("MINIO_BUCKET", "retail-lake"),
            postgres_dsn=env["POSTGRES_DSN"],
        )


DEFAULT_INGEST_DATE = "2011-12-09"

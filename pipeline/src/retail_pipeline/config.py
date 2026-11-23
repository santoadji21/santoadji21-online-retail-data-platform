import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    minio_endpoint: str
    minio_access_key: str
    minio_secret_key: str
    minio_bucket: str
    postgres_dsn: str
    alert_channel: str

    @classmethod
    def from_env(cls) -> "Settings":
        env = os.environ
        return cls(
            minio_endpoint=env["MINIO_ENDPOINT"],
            minio_access_key=env["MINIO_ACCESS_KEY"],
            minio_secret_key=env["MINIO_SECRET_KEY"],
            minio_bucket=env.get("MINIO_BUCKET", "retail-lake"),
            postgres_dsn=env["POSTGRES_DSN"],
            alert_channel=env.get("ALERT_CHANNEL", "telegram"),
        )


DEFAULT_INGEST_DATE = "2011-12-09"

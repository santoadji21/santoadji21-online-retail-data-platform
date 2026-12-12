import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from retail_pipeline.config import Settings


def get_s3():
    s = Settings.from_env()
    return boto3.client(
        "s3",
        endpoint_url=s.minio_endpoint,
        aws_access_key_id=s.minio_access_key,
        aws_secret_access_key=s.minio_secret_key,
        region_name="us-east-1",
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def put_bytes(key: str, data: bytes) -> None:
    get_s3().put_object(Bucket=Settings.from_env().minio_bucket, Key=key, Body=data)


def get_bytes(key: str) -> bytes:
    resp = get_s3().get_object(Bucket=Settings.from_env().minio_bucket, Key=key)
    return resp["Body"].read()


def exists(key: str) -> bool:
    try:
        get_s3().head_object(Bucket=Settings.from_env().minio_bucket, Key=key)
        return True
    except ClientError as e:
        if e.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return False
        raise


def copy_key(src: str, dst: str) -> None:
    """Salin objek di dalam bucket yang sama (server-side, tanpa unduh)."""
    bucket = Settings.from_env().minio_bucket
    get_s3().copy_object(Bucket=bucket, Key=dst, CopySource={"Bucket": bucket, "Key": src})


def delete_key(key: str) -> None:
    get_s3().delete_object(Bucket=Settings.from_env().minio_bucket, Key=key)


def object_size(key: str) -> int:
    return int(get_s3().head_object(Bucket=Settings.from_env().minio_bucket, Key=key)["ContentLength"])


def list_keys(prefix: str) -> list[str]:
    """Semua key di bawah prefix, terurut (deterministik)."""
    paginator = get_s3().get_paginator("list_objects_v2")
    keys: list[str] = []
    for page in paginator.paginate(Bucket=Settings.from_env().minio_bucket, Prefix=prefix):
        keys.extend(o["Key"] for o in page.get("Contents", []))
    return sorted(keys)

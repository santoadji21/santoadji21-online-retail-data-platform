"""Migrasi sekali objek MinIO dari tata letak lama ke medallion (PLAN bagian 6). Idempotent.

    raw/online_retail_ii/...       -> bronze/online_retail_ii/...   (CSV sumber + _meta.json, immutable)
    processed/year=/month=/...     -> silver/sales/year=/month=/...
    rejected/year=/month=/...      -> quarantine/sales/year=/month=/...

Setiap objek disalin lalu diverifikasi SHA-256 isinya sama persis. Objek tujuan yang sudah ada dengan isi
sama dilewati; isi berbeda adalah error (bronze tidak boleh ditimpa, dan silver/quarantine lama tidak boleh
diam-diam menimpa hasil baru). Objek lama hanya dihapus dengan --delete-old, setelah SEMUA objek terverifikasi.

Wajib dijalankan sebelum `make run` pada data lama: load_all_months mengosongkan bulan di silver.sales yang
tidak ditemukan di prefix silver/.

Pemakaian: uv run --project pipeline python scripts/migrate_medallion.py [--delete-old] [--dry-run]
"""

import argparse
import hashlib
import sys

from retail_pipeline import storage
from retail_pipeline.config import BRONZE_PREFIX, QUARANTINE_PREFIX, SILVER_PREFIX, Settings

MOVES = (
    ("raw/online_retail_ii/", BRONZE_PREFIX + "/"),
    ("processed/", SILVER_PREFIX + "/"),
    ("rejected/", QUARANTINE_PREFIX + "/"),
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def plan() -> list[tuple[str, str]]:
    return [(key, new + key[len(old) :]) for old, new in MOVES for key in storage.list_keys(old)]


def migrate(delete_old: bool = False, dry_run: bool = False) -> dict:
    s3, bucket = storage.get_s3(), Settings.from_env().minio_bucket
    pairs = plan()
    copied = skipped = 0
    for src, dst in pairs:
        src_hash = sha256(storage.get_bytes(src))
        if storage.exists(dst):
            if sha256(storage.get_bytes(dst)) != src_hash:
                raise SystemExit(f"GAGAL: {dst} sudah ada dengan isi berbeda dari {src}; tidak ditimpa")
            skipped += 1
            continue
        if dry_run:
            print(f"salin {src} -> {dst}")
            copied += 1
            continue
        s3.copy_object(Bucket=bucket, Key=dst, CopySource={"Bucket": bucket, "Key": src})
        if sha256(storage.get_bytes(dst)) != src_hash:
            raise SystemExit(f"GAGAL: verifikasi SHA-256 {dst} tidak cocok dengan {src}")
        copied += 1
    deleted = 0
    if delete_old and not dry_run:
        for src, _ in pairs:  # semua tujuan sudah terverifikasi di atas
            s3.delete_object(Bucket=bucket, Key=src)
            deleted += 1
    return {"objects": len(pairs), "copied": copied, "already_present": skipped, "deleted_old": deleted}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--delete-old", action="store_true", help="hapus objek lama setelah semua terverifikasi")
    parser.add_argument("--dry-run", action="store_true", help="hanya tampilkan rencana salin")
    args = parser.parse_args()
    result = migrate(delete_old=args.delete_old, dry_run=args.dry_run)
    print(" ".join(f"{k}={v}" for k, v in result.items()))
    if result["objects"] == 0:
        print("tidak ada objek tata letak lama; tidak ada yang perlu dimigrasi", file=sys.stderr)


if __name__ == "__main__":
    main()

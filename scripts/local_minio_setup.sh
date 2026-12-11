#!/usr/bin/env bash
# RUNTIME=local: siapkan MinIO lokal (server yang sudah jalan di mesin ini, bisa dipakai bersama proyek lain).
# Idempotent. Membuat:
#   - bucket MINIO_BUCKET
#   - policy "<bucket>-rw" yang HANYA boleh mengakses bucket itu
#   - user MINIO_ACCESS_KEY / MINIO_SECRET_KEY (kunci proyek) dengan policy tersebut
# Kredensial admin MinIO dibaca dari MINIO_ADMIN_USER / MINIO_ADMIN_PASSWORD; bila kosong dan berkas LaunchAgent
# macOS MINIO_PLIST ada, diambil dari EnvironmentVariables-nya. Kredensial admin hanya dipakai lewat variabel MC_HOST
# sementara: tidak ditulis ke ~/.mc/config.json, tidak ke .env, dan tidak dicetak.
set -euo pipefail

: "${MINIO_ENDPOINT:?isi MINIO_ENDPOINT di .env}" "${MINIO_BUCKET:?isi MINIO_BUCKET di .env}"
: "${MINIO_ACCESS_KEY:?isi MINIO_ACCESS_KEY di .env}" "${MINIO_SECRET_KEY:?isi MINIO_SECRET_KEY di .env}"
MC="${MC_BIN:-mc}"
command -v "$MC" >/dev/null || { echo "mc tidak ditemukan (brew install minio-mc)" >&2; exit 1; }
[ "${#MINIO_SECRET_KEY}" -ge 8 ] || { echo "MINIO_SECRET_KEY minimal 8 karakter" >&2; exit 1; }

PLIST="${MINIO_PLIST:-$HOME/Library/LaunchAgents/com.local.minio.plist}"
if [ -z "${MINIO_ADMIN_USER:-}" ] && [ -f "$PLIST" ]; then
  MINIO_ADMIN_USER="$(/usr/libexec/PlistBuddy -c 'Print :EnvironmentVariables:MINIO_ROOT_USER' "$PLIST" 2>/dev/null || true)"
  MINIO_ADMIN_PASSWORD="$(/usr/libexec/PlistBuddy -c 'Print :EnvironmentVariables:MINIO_ROOT_PASSWORD' "$PLIST" 2>/dev/null || true)"
fi
[ -n "${MINIO_ADMIN_USER:-}" ] && [ -n "${MINIO_ADMIN_PASSWORD:-}" ] \
  || { echo "kredensial admin MinIO tidak ada: isi MINIO_ADMIN_USER dan MINIO_ADMIN_PASSWORD (hanya di environment)" >&2; exit 1; }

scheme="${MINIO_ENDPOINT%%://*}"; hostport="${MINIO_ENDPOINT#*://}"
export MC_HOST_retailadmin="${scheme}://${MINIO_ADMIN_USER}:${MINIO_ADMIN_PASSWORD}@${hostport}"
export MC_HOST_retailcheck="${scheme}://${MINIO_ACCESS_KEY}:${MINIO_SECRET_KEY}@${hostport}"
unset MINIO_ADMIN_PASSWORD

"$MC" --quiet admin info retailadmin >/dev/null 2>&1 \
  || { echo "MinIO di $MINIO_ENDPOINT tidak menerima kredensial admin (server jalan? endpoint benar?)" >&2; exit 1; }

POLICY="${MINIO_BUCKET}-rw"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
cat >"$tmp" <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {"Effect": "Allow", "Action": ["s3:GetBucketLocation", "s3:ListBucket", "s3:ListBucketMultipartUploads"],
     "Resource": ["arn:aws:s3:::${MINIO_BUCKET}"]},
    {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"],
     "Resource": ["arn:aws:s3:::${MINIO_BUCKET}/*"]}
  ]
}
JSON

"$MC" --quiet mb --ignore-existing "retailadmin/${MINIO_BUCKET}" >/dev/null
"$MC" --quiet admin policy create retailadmin "$POLICY" "$tmp" >/dev/null
"$MC" --quiet admin user add retailadmin "$MINIO_ACCESS_KEY" "$MINIO_SECRET_KEY" >/dev/null
# attach gagal bila policy sudah terpasang; itu bukan galat untuk skrip idempotent.
"$MC" --quiet admin policy attach retailadmin "$POLICY" --user "$MINIO_ACCESS_KEY" >/dev/null 2>&1 || true

# Bukti: kunci proyek bisa menulis/membaca bucket-nya, dan TIDAK bisa membuat bucket lain.
probe="retailcheck/${MINIO_BUCKET}/_setup_probe"
echo ok | "$MC" --quiet pipe "$probe" >/dev/null && "$MC" --quiet cat "$probe" >/dev/null && "$MC" --quiet rm "$probe" >/dev/null
if "$MC" --quiet mb "retailcheck/${MINIO_BUCKET}-forbidden-probe" >/dev/null 2>&1; then
  "$MC" --quiet rb "retailadmin/${MINIO_BUCKET}-forbidden-probe" >/dev/null 2>&1 || true
  echo "PERINGATAN: kunci proyek bisa membuat bucket lain; periksa policy" >&2; exit 1
fi
echo "minio lokal siap: bucket ${MINIO_BUCKET} di ${MINIO_ENDPOINT}, user ${MINIO_ACCESS_KEY} hanya untuk bucket itu"

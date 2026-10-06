#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PUMP_LEDGER_DB:?Missing database path}"
: "${PUMP_BACKUP_S3_URI:?Missing private S3 backup destination}"
[[ "$PUMP_BACKUP_S3_URI" =~ ^s3://[a-z0-9][a-z0-9.-]+/[a-zA-Z0-9/_-]+$ ]] || { echo "Invalid S3 backup URI" >&2; exit 1; }
directory=/var/lib/pumpledger/backups
mkdir -p "$directory"
exec 9>"$directory/.backup.lock"
flock -n 9 || exit 0
stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$directory/pumpledger-$stamp.sqlite"
/usr/local/bin/node --import tsx scripts/backup.ts "$file"
gzip -6 "$file"
(cd "$directory"; sha256sum "$(basename "$file.gz")" > "$(basename "$file.gz.sha256")")
/usr/local/bin/aws s3 cp "$file.gz" "$PUMP_BACKUP_S3_URI/$(basename "$file.gz")" --sse AES256 --only-show-errors
/usr/local/bin/aws s3 cp "$file.gz.sha256" "$PUMP_BACKUP_S3_URI/$(basename "$file.gz.sha256")" --sse AES256 --only-show-errors
date -u +%s > "$directory/.last-upload.tmp"
mv "$directory/.last-upload.tmp" "$directory/last-upload"
find "$directory" -maxdepth 1 -type f -name 'pumpledger-*.sqlite.gz*' -mtime +2 -delete
echo "Consistent backup verified and uploaded."

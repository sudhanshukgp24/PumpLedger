#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID -eq 0 && $# -eq 2 && "$2" == RESTORE && -f "$1" ]] || { echo "Usage: sudo bash restore.sh VERIFIED-BACKUP.sqlite RESTORE" >&2; exit 1; }
backup=$(realpath "$1")
database=/var/lib/pumpledger/pump-ledger.sqlite
[[ "$backup" != "$database" ]] || { echo "Choose a separate backup file." >&2; exit 1; }
cd /opt/pumpledger/current
/usr/local/bin/node scripts/check-backup.mjs "$backup" --require-owner
exec 9>/opt/pumpledger/.deployment.lock
flock -n 9 || { echo "Another deployment or restore is running." >&2; exit 1; }
systemctl stop pumpledger-backup.timer pumpledger-monitor.timer pumpledger-backup.service pumpledger.service
rescue="/var/lib/pumpledger/backups/pre-restore-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
runuser -u pumpledger -- env PUMP_LEDGER_DB="$database" /usr/local/bin/node --import tsx scripts/backup.ts "$rescue"
install -m 600 -o pumpledger -g pumpledger "$backup" "$database.restore"
/usr/local/bin/node scripts/invalidate-restored-sessions.mjs "$database.restore"
# All application and backup writers are stopped before replacing SQLite and its WAL.
rm -f "$database-wal" "$database-shm"
mv "$database.restore" "$database"
systemctl start pumpledger.service
systemctl start pumpledger-backup.timer pumpledger-monitor.timer
echo "Backup restored. All users must sign in again. Pre-restore rescue copy retained: $rescue"

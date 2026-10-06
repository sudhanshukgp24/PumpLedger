#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID -eq 0 && $# -eq 1 && -f "$1" ]] || { echo "Usage: sudo bash install-release.sh RELEASE.tar.gz" >&2; exit 1; }
[[ -f /etc/pumpledger/production.env ]] || { echo "Run host bootstrap first." >&2; exit 1; }
set -a
# shellcheck disable=SC1091
source /etc/pumpledger/production.env
set +a
unset PUMP_BUILD_DIR
[[ "${PUMP_LEDGER_DB:-}" == /var/lib/pumpledger/pump-ledger.sqlite ]] || { echo "Unexpected production database path." >&2; exit 1; }
exec 9>/opt/pumpledger/.deployment.lock
flock -n 9 || { echo "Another deployment is running." >&2; exit 1; }
artifact=$(realpath "$1")
[[ -f "$artifact.sha256" ]] || { echo "Missing release checksum." >&2; exit 1; }
(cd "$(dirname "$artifact")"; sha256sum --check "$(basename "$artifact.sha256")")
if tar -tzf "$artifact" | awk 'BEGIN { bad=0 } /^\// || /(^|\/)\.\.($|\/)/ { bad=1 } END { exit !bad }'; then
  echo "Unsafe archive paths." >&2; exit 1
fi
if tar -tvzf "$artifact" | awk 'BEGIN { bad=0 } /^[lh]/ { bad=1 } END { exit !bad }'; then
  echo "Archive links are not allowed." >&2; exit 1
fi
release="/opt/pumpledger/releases/$(date -u +%Y%m%dT%H%M%SZ)-$RANDOM"
install -d -m 750 -o pumpledger -g pumpledger "$release"
tar -xzf "$artifact" -C "$release" --no-same-owner --no-same-permissions
chown -R pumpledger:pumpledger "$release"
chmod -R u+rwX,go-rwx "$release"
# Build on Linux, against an isolated build database. Never build against the live data file.
runuser -u pumpledger -- env PUMP_LEDGER_DB="$release/.build-data/pump-ledger.sqlite" npm --prefix "$release" ci --include=dev --no-audit --no-fund
(cd "$release"; runuser -u pumpledger -- /usr/local/bin/node scripts/build-production.mjs)
install -d -m 700 -o pumpledger -g pumpledger "$release/.next/cache"
chmod +x "$release"/deploy/ec2/*.sh
previous=$(readlink -f /opt/pumpledger/current || true)
if [[ -f "$PUMP_LEDGER_DB" && -n "$previous" ]]; then
  systemctl start pumpledger-backup.service
fi
chown -R root:pumpledger "$release"
chmod -R u=rwX,g=rX,o= "$release"
chown -R pumpledger:pumpledger "$release/.next/cache"
systemctl stop pumpledger.service || true
ln -s "$release" /opt/pumpledger/.current-new
mv -Tf /opt/pumpledger/.current-new /opt/pumpledger/current
if [[ ! -f "$PUMP_LEDGER_DB" ]]; then
  echo "Release installed. Provision the first owner using production:init, then start pumpledger.service and run the first backup."
  exit 0
fi
systemctl enable pumpledger.service
systemctl restart pumpledger.service
healthy=0
for _attempt in {1..30}; do
  if curl --fail --silent --max-time 3 http://127.0.0.1:3000/api/health >/dev/null; then healthy=1; break; fi
  sleep 1
done
if (( healthy == 0 )); then
  systemctl stop pumpledger.service
  if [[ -n "$previous" ]]; then
    ln -s "$previous" /opt/pumpledger/.current-rollback
    mv -Tf /opt/pumpledger/.current-rollback /opt/pumpledger/current
    systemctl restart pumpledger.service
  fi
  echo "New release failed its health check. Previous code restored; financial data was not rolled back." >&2
  exit 1
fi
systemctl start pumpledger-backup.service
systemctl enable --now pumpledger-backup.timer pumpledger-monitor.timer
curl --fail --silent --show-error --max-time 30 "$PUMP_PUBLIC_URL/api/health"
echo "Release installed and healthy."

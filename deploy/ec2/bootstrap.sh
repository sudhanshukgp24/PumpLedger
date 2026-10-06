#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo on the EC2 instance." >&2; exit 1; }
[[ $# -eq 1 && -f "$1" ]] || { echo "Usage: sudo bash bootstrap.sh /absolute/path/production.env" >&2; exit 1; }
# The environment file is administrator-owned configuration, not application input.
set -a
# shellcheck disable=SC1090
source "$1"
set +a
# shellcheck disable=SC1091
source /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 ]] || { echo "This bootstrap targets a dedicated Ubuntu 24.04 EC2 instance." >&2; exit 1; }
[[ "${PUMP_DOMAIN:-}" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ && "$PUMP_DOMAIN" == *.* ]] || { echo "Set a valid PUMP_DOMAIN." >&2; exit 1; }
[[ "${PUMP_PUBLIC_URL:-}" == "https://$PUMP_DOMAIN" && "${PUMP_REGISTRATION_ENABLED:-}" == 0 ]] || { echo "Use a matching HTTPS origin and closed registration." >&2; exit 1; }
[[ "${PUMP_LEDGER_DB:-}" == /var/lib/pumpledger/pump-ledger.sqlite ]] || { echo "Use the dedicated production database path." >&2; exit 1; }
[[ "${PUMP_BACKUP_S3_URI:-}" =~ ^s3://[a-z0-9][a-z0-9.-]+/[a-zA-Z0-9/_-]+$ ]] || { echo "Set a dedicated private S3 backup destination." >&2; exit 1; }
if [[ ! -f /etc/pumpledger/production.env ]]; then
  for other in nginx apache2 caddy; do
    if systemctl is-active --quiet "$other"; then
      echo "An existing web server is running. Use a dedicated instance or configure its routing explicitly." >&2
      exit 1
    fi
  done
fi
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install --yes ca-certificates curl gnupg xz-utils unzip build-essential sqlite3 debian-keyring debian-archive-keyring apt-transport-https
temporary=$(mktemp -d)
trap 'rm -rf "$temporary"' EXIT
case "$(uname -m)" in
  x86_64) arch=x64 ;;
  aarch64) arch=arm64 ;;
  *) echo "Unsupported CPU architecture." >&2; exit 1 ;;
esac
version=24.21.0
archive="node-v$version-linux-$arch.tar.xz"
curl --fail --silent --show-error --location "https://nodejs.org/dist/v$version/$archive" -o "$temporary/$archive"
curl --fail --silent --show-error --location "https://nodejs.org/dist/v$version/SHASUMS256.txt" -o "$temporary/SHASUMS256.txt"
(cd "$temporary"; awk -v name="$archive" '$2 == name' SHASUMS256.txt | sha256sum --check --status)
tar -xJf "$temporary/$archive" -C /usr/local --strip-components=1 --no-same-owner
if ! command -v aws >/dev/null; then
  curl --fail --silent --show-error --location https://awscli.amazonaws.com/v2/install.sh -o "$temporary/aws-install.sh"
  (umask 022; bash "$temporary/aws-install.sh" --system)
fi
if [[ "${PUMP_TLS_MODE:-domain}" != ip ]] && ! command -v caddy >/dev/null; then
  curl --fail --silent --show-error --location https://dl.cloudsmith.io/public/caddy/stable/gpg.key -o "$temporary/caddy.key"
  gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg "$temporary/caddy.key"
  curl --fail --silent --show-error --location https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
  chmod 644 /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install --yes caddy
fi
id pumpledger >/dev/null 2>&1 || useradd --system --user-group --home-dir /var/lib/pumpledger --shell /usr/sbin/nologin pumpledger
install -d -m 750 -o root -g pumpledger /etc/pumpledger /opt/pumpledger /opt/pumpledger/releases
install -d -m 700 -o pumpledger -g pumpledger /var/lib/pumpledger /var/lib/pumpledger/backups /var/lib/pumpledger/android
install -m 640 -o root -g pumpledger "$1" /etc/pumpledger/production.env
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
install -m 644 "$here"/*.service "$here"/*.timer /etc/systemd/system/
systemctl daemon-reload
if [[ "${PUMP_TLS_MODE:-domain}" == ip ]]; then
  bash "$here/install-ip-https.sh" "$PUMP_DOMAIN"
else
  install -d /etc/systemd/system/caddy.service.d
  printf '[Service]\nEnvironmentFile=/etc/pumpledger/production.env\n' > /etc/systemd/system/caddy.service.d/pumpledger.conf
  install -m 644 "$here/Caddyfile" /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
  systemctl daemon-reload
  systemctl enable caddy
  systemctl restart caddy
fi
echo "Host prepared. Install a release and provision the owner before starting the pilot."

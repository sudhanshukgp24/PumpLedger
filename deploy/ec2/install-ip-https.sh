#!/usr/bin/env bash
# Dedicated-host HTTPS using the same Elastic-IP/Certbot approach as Fairdeal.
set -euo pipefail
[[ $EUID -eq 0 && $# -eq 1 && "$1" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "Usage: sudo install-ip-https.sh PUBLIC_IPV4" >&2; exit 1; }
ip=$1
python3 -c 'import ipaddress,sys; address=ipaddress.ip_address(sys.argv[1]); assert address.is_global and address.version == 4' "$ip"
token=$(curl --fail --silent --max-time 5 -X PUT -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' http://169.254.169.254/latest/api/token)
actual=$(curl --fail --silent --max-time 5 -H "X-aws-ec2-metadata-token: $token" http://169.254.169.254/latest/meta-data/public-ipv4)
[[ "$actual" == "$ip" ]] || { echo "IP does not belong to this host." >&2; exit 1; }
apt-get install --yes nginx python3-venv
python3 -m venv /opt/pumpledger/certbot
/opt/pumpledger/certbot/bin/pip install 'certbot==5.4.0'
install -d -m 755 /var/www/letsencrypt
cat > /etc/nginx/nginx.conf <<'NGINX'
user www-data;
worker_processes auto;
pid /run/nginx.pid;
include /etc/nginx/modules-enabled/*.conf;
events { worker_connections 1024; }
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  server_tokens off;
  access_log off;
  error_log /var/log/nginx/error.log warn;
  client_max_body_size 8m;
  sendfile on;
  gzip on;
  gzip_types text/css application/javascript application/json image/svg+xml;
  include /etc/nginx/conf.d/*.conf;
}
NGINX
if [[ ! -f /etc/letsencrypt/live/pumpledger-ip/fullchain.pem ]]; then
  cat > /etc/nginx/conf.d/pumpledger.conf <<NGINX
server {
  listen 80 default_server;
  server_name $ip;
  location ^~ /.well-known/acme-challenge/ { root /var/www/letsencrypt; }
  location / { return 503; }
}
NGINX
  nginx -t
  systemctl enable --now nginx
  systemctl reload nginx
  /opt/pumpledger/certbot/bin/certbot certonly --non-interactive --agree-tos --register-unsafely-without-email \
    --preferred-profile shortlived --webroot --webroot-path /var/www/letsencrypt --ip-address "$ip" --cert-name pumpledger-ip
fi
cat > /etc/nginx/conf.d/pumpledger.conf <<NGINX
server {
  listen 80 default_server;
  server_name $ip;
  location ^~ /.well-known/acme-challenge/ { root /var/www/letsencrypt; }
  location / { return 308 https://$ip\$request_uri; }
}
server {
  listen 443 ssl default_server;
  server_name $ip;
  ssl_certificate /etc/letsencrypt/live/pumpledger-ip/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/pumpledger-ip/privkey.pem;
  ssl_protocols TLSv1.2 TLSv1.3;
  add_header Strict-Transport-Security "max-age=31536000" always;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_read_timeout 60s;
    proxy_buffering off;
  }
}
NGINX
nginx -t
systemctl enable --now nginx
systemctl reload nginx
cat > /etc/systemd/system/pumpledger-cert-renew.service <<'UNIT'
[Unit]
Description=Renew PumpLedger short-lived IP certificate
After=network-online.target nginx.service
[Service]
Type=oneshot
ExecStart=/opt/pumpledger/certbot/bin/certbot renew --quiet --deploy-hook "/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx"
UNIT
cat > /etc/systemd/system/pumpledger-cert-renew.timer <<'UNIT'
[Unit]
Description=Check PumpLedger HTTPS certificate twice daily
[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=900
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now pumpledger-cert-renew.timer
echo "Trusted IP HTTPS configured with automatic renewal."

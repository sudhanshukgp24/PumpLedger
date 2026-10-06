#!/usr/bin/env bash
set -euo pipefail
healthy=1
curl --fail --silent --max-time 10 http://127.0.0.1:3000/api/health >/dev/null || healthy=0
[[ -n "${PUMP_PUBLIC_URL:-}" ]] && curl --fail --silent --max-time 15 "$PUMP_PUBLIC_URL/api/health" >/dev/null || healthy=0
last=0
if [[ -f /var/lib/pumpledger/backups/last-upload ]]; then
  read -r last < /var/lib/pumpledger/backups/last-upload
fi
[[ "$last" =~ ^[0-9]+$ ]] || last=0
age=$(( $(date -u +%s) - last ))
(( age >= 0 && age < 7200 )) || healthy=0
disk=$(df --output=pcent /var/lib/pumpledger | tail -n 1 | tr -dc '0-9')
(( disk < 80 )) || healthy=0
/usr/local/bin/aws cloudwatch put-metric-data --namespace PumpLedger/Pilot --metric-data \
  "MetricName=Healthy,Dimensions=[{Name=Deployment,Value=${PUMP_DOMAIN:?}}],Value=$healthy,Unit=Count" \
  "MetricName=DiskUsed,Dimensions=[{Name=Deployment,Value=$PUMP_DOMAIN}],Value=$disk,Unit=Percent" \
  "MetricName=BackupAge,Dimensions=[{Name=Deployment,Value=$PUMP_DOMAIN}],Value=$age,Unit=Seconds"
echo "Health=$healthy DiskUsed=$disk BackupAge=$age"
(( healthy == 1 ))

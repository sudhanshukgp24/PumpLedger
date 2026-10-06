import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';
import { packageProduction } from './package-production.mjs';

process.umask(0o077);
const region = process.env.AWS_REGION ?? 'ap-south-1';
const stackName = process.argv[2];
if (!/^pumpledger-pilot-[a-zA-Z0-9-]+$/.test(stackName ?? '')) throw new Error('Supply a dedicated pumpledger-pilot-* stack.');
const aws = (args) => execFileSync('aws', [...args, '--region', region, '--output', 'json'], { encoding: 'utf8' });
if (JSON.parse(aws(['sts', 'get-caller-identity'])).Account !== '824909356767') throw new Error('Unexpected AWS account.');
const stack = JSON.parse(aws(['cloudformation', 'describe-stacks', '--stack-name', stackName])).Stacks[0];
if (stack.StackStatus !== 'CREATE_COMPLETE' && stack.StackStatus !== 'UPDATE_COMPLETE') throw new Error('Stack is not ready.');
const output = Object.fromEntries(stack.Outputs.map(item => [item.OutputKey, item.OutputValue]));
const instance = JSON.parse(aws(['ec2', 'describe-instances', '--instance-ids', output.InstanceId])).Reservations[0].Instances[0];
if (!instance.Tags.some(tag => tag.Key === 'Product' && tag.Value === 'PumpLedger') || instance.PublicIpAddress !== output.PublicIp) throw new Error('Dedicated instance or reserved IP mismatch.');
const ssm = JSON.parse(aws(['ssm', 'describe-instance-information', '--filters', JSON.stringify([{ Key: 'InstanceIds', Values: [output.InstanceId] }])])).InstanceInformationList[0];
if (ssm?.PingStatus !== 'Online') throw new Error('SSM agent is not online yet.');
const deploymentDirectory = join(homedir(), '.config/pumpledger/deployment');
mkdirSync(deploymentDirectory, { recursive: true, mode: 0o700 });
const environment = `NODE_ENV=production\nPUMP_PUBLIC_URL=${output.StationUrl}\nPUMP_DOMAIN=${output.PublicIp}\nPUMP_TLS_MODE=ip\nPUMP_REGISTRATION_ENABLED=0\nPUMP_LEDGER_DB=/var/lib/pumpledger/pump-ledger.sqlite\nAWS_REGION=${region}\nPUMP_BACKUP_S3_URI=${output.BackupS3Uri}\n`;
const pilot = JSON.stringify({ ownerName: 'Station Owner', ownerEmail: 'owner@pumpledger.local', organization: 'PumpLedger pilot', stationName: 'Pilot station' });
const release = packageProduction();
const key = `releases/${basename(release.artifact)}`;
for (const suffix of ['', '.sha256']) execFileSync('aws', ['s3', 'cp', release.artifact + suffix, `s3://${output.BackupBucket}/${key}${suffix}`, '--sse', 'AES256', '--only-show-errors', '--region', region], { stdio: 'inherit' });
const encode = value => Buffer.from(value).toString('base64');
const remote = `#!/bin/bash
set -euo pipefail
umask 077
[[ ! -f /var/lib/pumpledger/pump-ledger.sqlite ]] || { echo 'First deployment only: existing station data will not be reinitialized.' >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
stage=$(mktemp -d /tmp/pumpledger-XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
apt-get update -qq
apt-get install -y -qq curl unzip ca-certificates
if ! command -v aws >/dev/null; then
  curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o "$stage/awscli.zip"
  unzip -q "$stage/awscli.zip" -d "$stage"
  (umask 022; "$stage/aws/install")
fi
cd "$stage"
aws s3 cp 's3://${output.BackupBucket}/${key}' '${basename(release.artifact)}' --only-show-errors --region '${region}'
aws s3 cp 's3://${output.BackupBucket}/${key}.sha256' '${basename(release.artifact)}.sha256' --only-show-errors --region '${region}'
echo '${release.sha256}  ${basename(release.artifact)}' | sha256sum --check
sha256sum --check '${basename(release.artifact)}.sha256'
mkdir source
tar -xzf '${basename(release.artifact)}' -C source --no-same-owner
printf '%s' '${encode(environment)}' | base64 -d > production.env
printf '%s' '${encode(pilot)}' | base64 -d > pilot.json
bash source/deploy/ec2/bootstrap.sh "$stage/production.env"
bash source/deploy/ec2/install-release.sh "$stage/${basename(release.artifact)}"
install -m 640 -o root -g pumpledger pilot.json /etc/pumpledger/pilot.json
set -a
source /etc/pumpledger/production.env
set +a
cd /opt/pumpledger/current
runuser -u pumpledger -- /usr/local/bin/node --import tsx scripts/provision-pilot.ts --config /etc/pumpledger/pilot.json --activation-file /var/lib/pumpledger/owner-activation.json
systemctl enable --now pumpledger.service
ready=0
for attempt in {1..45}; do
  if curl -fsS --max-time 3 http://127.0.0.1:3000/api/health >/dev/null; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { systemctl status pumpledger.service --no-pager; exit 1; }
systemctl start pumpledger-backup.service
systemctl enable --now pumpledger-backup.timer pumpledger-monitor.timer
systemctl start pumpledger-monitor.service
/usr/local/bin/node scripts/check-production.mjs "$PUMP_PUBLIC_URL"
echo 'PumpLedger production deployment completed.'
`;
const request = join(deploymentDirectory, 'ssm-deploy-request.json');
writeFileSync(request, JSON.stringify({ InstanceIds: [output.InstanceId], DocumentName: 'AWS-RunShellScript', Comment: 'PumpLedger dedicated pilot first deployment', TimeoutSeconds: 3600, Parameters: { commands: [remote], executionTimeout: ['3600'] } }), { mode: 0o600 });
const command = JSON.parse(aws(['ssm', 'send-command', '--cli-input-json', `file://${request}`])).Command;
const evidence = { stackName, account: '824909356767', region, ...output, release: basename(release.artifact), releaseSha256: release.sha256, commandId: command.CommandId, submittedAt: new Date().toISOString() };
writeFileSync(join(deploymentDirectory, 'deployment.json'), JSON.stringify(evidence, null, 2), { mode: 0o600 });
console.log(JSON.stringify(evidence, null, 2));

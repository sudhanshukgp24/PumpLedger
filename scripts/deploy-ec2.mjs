import { existsSync, lstatSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { packageProduction } from "./package-production.mjs";
const args = process.argv.slice(2);
const option = (name, fallback) =>
  args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const host = option("--host"),
  user = option("--user", "ubuntu");
if (
  !host ||
  !/^[a-zA-Z0-9.-]+$/.test(host) ||
  !/^[a-z_][a-z0-9_-]*$/.test(user)
)
  throw new Error(
    "Usage: npm run production:deploy -- --host EC2_HOST --key /path/key.pem --env /path/production.env [--pilot /path/pilot.json]",
  );
if (!option("--key") || !option("--env"))
  throw new Error("Supply --key and --env files.");
const key = resolve(option("--key", "")),
  environment = resolve(option("--env", "")),
  pilot = option("--pilot");
for (const file of [key, environment, ...(pilot ? [resolve(pilot)] : [])])
  if (!existsSync(file) || !lstatSync(file).isFile())
    throw new Error("A deployment input file does not exist.");
const sshOptions = [
  "-i",
  key,
  "-o",
  "BatchMode=yes",
  "-o",
  "StrictHostKeyChecking=yes",
  "-o",
  "ConnectTimeout=15",
];
const target = `${user}@${host}`;
const upload = execFileSync(
  "ssh",
  [...sshOptions, target, "mktemp -d /tmp/pumpledger-XXXXXXXX"],
  { encoding: "utf8" },
).trim();
if (!/^\/tmp\/pumpledger-[A-Za-z0-9]+$/.test(upload))
  throw new Error("Unexpected remote staging path.");
const { artifact } = packageProduction();
const send = (file, name) =>
  execFileSync(
    "scp",
    [...sshOptions, resolve(file), `${target}:${upload}/${name}`],
    { stdio: "inherit" },
  );
send(artifact, artifact.split("/").at(-1));
send(`${artifact}.sha256`, artifact.split("/").at(-1) + ".sha256");
send(environment, "production.env");
if (pilot) send(pilot, "pilot.json");
const remote = `set -euo pipefail
upload=$1
trap 'rm -rf "$upload"' EXIT
cd "$upload"
sha256sum --check *.sha256
archive=$(find "$upload" -maxdepth 1 -name 'pumpledger-*.tar.gz' -type f)
if [[ -f "$upload/pilot.json" ]] && sudo -n test -f /var/lib/pumpledger/pump-ledger.sqlite; then
  echo '--pilot is for a new server only. Existing station data will not be reinitialized.' >&2
  exit 1
fi
mkdir source
tar -xzf "$archive" -C source
sudo -n bash source/deploy/ec2/bootstrap.sh "$upload/production.env"
sudo -n bash source/deploy/ec2/install-release.sh "$archive"
if [[ -f "$upload/pilot.json" ]]; then
  sudo -n install -m 640 -o root -g pumpledger "$upload/pilot.json" /etc/pumpledger/pilot.json
  sudo -n bash -c 'set -a; source /etc/pumpledger/production.env; set +a; cd /opt/pumpledger/current; runuser -u pumpledger -- /usr/local/bin/node --import tsx scripts/provision-pilot.ts --config /etc/pumpledger/pilot.json --activation-file /var/lib/pumpledger/owner-activation.json'
  sudo -n systemctl enable --now pumpledger.service
  sudo -n systemctl start pumpledger-backup.service
  sudo -n systemctl enable --now pumpledger-backup.timer pumpledger-monitor.timer
fi
ready=0
for _attempt in {1..30}; do
  if curl --fail --silent http://127.0.0.1:3000/api/health >/dev/null; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo 'Application did not become healthy.' >&2; exit 1; }
sudo -n bash -c 'set -a; source /etc/pumpledger/production.env; set +a; cd /opt/pumpledger/current; /usr/local/bin/node scripts/check-production.mjs "$PUMP_PUBLIC_URL"'
`;
execFileSync("ssh", [...sshOptions, target, "bash", "-s", "--", upload], {
  input: remote,
  stdio: ["pipe", "inherit", "inherit"],
});
console.log(
  "Deployment completed. The first owner's activation link remains in a private server file; it was not printed or emailed.",
);

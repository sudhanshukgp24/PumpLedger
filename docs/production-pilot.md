# One-station production pilot

This runbook deploys PumpLedger to a dedicated EC2 instance for one real station. The local three-year sample and existing localhost accounts are never included. The deployment starts with one empty station and an owner who sets their own password using a private, single-use link.

## Deployment status

Production source, infrastructure and deployment automation are prepared locally. No EC2 instance, S3 bucket, DNS record or production account has been created by these scripts yet. Local tests do not establish that an actual Ubuntu host, AWS permissions, DNS, TLS issuance or off-host backups work; those are deployment acceptance checks below.

Required rollout inputs:

- Confirm the intended AWS account and Mumbai region. The locally configured CLI identifies account `824909356767`, IAM user `fairdeal_deploy`; confirm this belongs to the deployment before using it.
- Either provide an existing **dedicated Ubuntu 24.04 EC2** address, SSH username/key file path and verified SSH host fingerprint, or select the VPC, public subnet and EC2 key-pair name for a new instance.
- Provide a domain/subdomain, DNS access and TLS contact email.
- Provide the friend's owner name/email, organization and station name.
- Agree the station's cutover date/time, opening meters, physical stock, fuel rates and any customer balances to carry forward.
- A permanent Android release key has been generated locally in `~/.config/pumpledger/android-release/`. Keep a secure backup of this private directory. The current signed APK accepts the HTTPS domain through its existing first-launch Server screen; an operational backend is still required.

Never paste private keys, passwords or activation URLs into chat, tickets or source control.

## Architecture

```mermaid
flowchart LR
  W[Web browser] -->|HTTPS| C[Caddy :443]
  A[Signed Android app] -->|HTTPS| C
  C -->|Loopback| N[Next.js :3000]
  N --> D[(Private SQLite + evidence)]
  D --> B[Hourly consistent backup]
  B --> S[(Private versioned S3)]
  M[Health / disk / backup monitor] --> CW[CloudWatch alarms]
```

Use one application process on one instance. The SQLite database, evidence and operational records live outside immutable release directories in `/var/lib/pumpledger`. Code updates switch `/opt/pumpledger/current` atomically after a successful build. Failed application health checks restore previous code without restoring old financial data.

The infrastructure template uses `t3.medium` (2 vCPU, 4 GiB), 60 GB encrypted gp3 storage, a stable Elastic IP and Ubuntu 24.04 amd64. These are an initial pilot size, not measured capacity guarantees. Standard T3 credits prevent unlimited-mode CPU-credit charges but can throttle sustained load. Review actual usage before increasing size. AWS charges for compute, storage, IPv4, S3 and monitoring; confirm current regional pricing before creation. [T3 specification](https://aws.amazon.com/ec2/instance-types/t3/), [AWS Pricing Calculator](https://calculator.aws/).

The template retains the instance, backup bucket, root volume and Elastic IP when the stack is deleted. This protects data but can leave billable resources. Decommission deliberately after verified backup export; stack deletion alone is not a cleanup procedure.

## 1. Create or select infrastructure

`deploy/ec2/infrastructure.json` is a CloudFormation template, not an executed deployment. It creates:

- A dedicated private, encrypted, versioned S3 bucket with a 30-day current-backup lifecycle, seven-day noncurrent retention and incomplete-upload cleanup.
- An EC2 role with SSM access, S3 **write-only** access to `pumpledger/`, and CloudWatch metric publishing limited to `PumpLedger/Pilot`.
- A security group allowing 80/443 and SSH from one approved `/32` address. Port 3000 is never exposed.
- An encrypted root disk, IMDSv2 requirement and health, disk, backup-age and CPU alarms.

Select a public subnet with an internet gateway route. Supply an official Ubuntu 24.04 amd64 AMI for `ap-south-1`; verify its publisher before selection. CloudFormation validation only checks template structure, not whether selected AMI/VPC/subnet/key pair are valid or whether provisioning is permitted.

```sh
aws cloudformation validate-template \
  --template-body file://deploy/ec2/infrastructure.json \
  --region ap-south-1
```

Create the stack in the confirmed account using its parameters. It requires `CAPABILITY_IAM`. Read the stack outputs for the instance ID, public IP and backup S3 URI. If using an existing dedicated server, apply the equivalent security-group, IAM and S3 controls using the two example policy files and lifecycle file in `deploy/ec2/`.

Create a DNS A record pointing the selected domain to the Elastic IP. Do not publish an AAAA record unless IPv6 connectivity is actually configured. Check DNS propagation and network access before installation. Caddy manages certificate issuance and renewal. [EC2 security-group guidance](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html), [IMDSv2 guidance](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html), [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https).

CloudWatch alarms have no notification destination configured. Set an operational recipient/incident integration in the AWS console and test it before relying on alerts. The application bell is for reading approvals; it is not an infrastructure incident channel.

## 2. Prepare private deployment configuration

Copy `deploy/ec2/production.env.example` and `deploy/ec2/pilot.example.json` to a private location outside the repository and restrict permissions to the deployer. Fill every field. The trusted environment file is sourced by administrative shell scripts; do not use untrusted input in it.

```dotenv
NODE_ENV=production
NEXT_TELEMETRY_DISABLED=1
PUMP_LEDGER_DB=/var/lib/pumpledger/pump-ledger.sqlite
PUMP_PUBLIC_URL=https://YOUR_DOMAIN
PUMP_DOMAIN=YOUR_DOMAIN
PUMP_TLS_EMAIL=YOUR_TLS_CONTACT_EMAIL
PUMP_REGISTRATION_ENABLED=0
AWS_DEFAULT_REGION=ap-south-1
PUMP_BACKUP_S3_URI=s3://YOUR_PRIVATE_BUCKET/pumpledger
```

The four pilot JSON keys are `ownerName`, `ownerEmail`, `organization` and `stationName`. They are real identity metadata, not sample transactions. Initialization refuses a database that already contains a workspace.

Confirm the SSH host fingerprint through the EC2 console/another trusted channel and add the verified host to `known_hosts`. The deployer requires `StrictHostKeyChecking=yes` and noninteractive sudo. It never accepts an unknown host automatically.

## 3. Install the pilot

```sh
npm ci
npm run production:deploy -- \
  --host EC2_PUBLIC_ADDRESS \
  --user ubuntu \
  --key /absolute/private/ec2-key.pem \
  --env /absolute/private/production.env \
  --pilot /absolute/private/pilot.json
```

This packages source without databases, uploaded evidence, environment secrets or signing keys; verifies the archive checksum remotely; installs Node 24.21.0 LTS, Caddy and AWS CLI; builds on Linux against a temporary database; and provisions the station. The application runs as an unprivileged systemd user with HTTPS at Caddy and a loopback-only backend. Production starts only with an explicit database path, HTTPS origin, closed registration and an active owner. Next.js recommends a reverse proxy for self-hosting. [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting), [Node releases](https://nodejs.org/en/download), [Caddy installation](https://caddyserver.com/docs/install).

The new owner's link is stored with restricted permissions at `/var/lib/pumpledger/owner-activation.json`. It expires after 24 hours and can be used once. Deliver it privately to the owner through an agreed secure channel; no email/SMS is sent automatically. Remove the private activation file after successful activation. The owner then creates staff in Settings and issues their access links.

Use `--pilot` only once on a new server. Later updates omit it:

```sh
npm run production:deploy -- \
  --host EC2_PUBLIC_ADDRESS --user ubuntu \
  --key /absolute/private/ec2-key.pem \
  --env /absolute/private/production.env
```

Changing production configuration may affect the currently running service during bootstrap. Apply updates during an agreed maintenance window and retain at least the previous release. Do not run `demo`, `sample:data` or open workspace registration in production. There is no automatic import of the developer database.

## 4. Configure the real station and cut over

Owner setup:

1. Confirm station identity and address.
2. Add fuel products, correct rates and measurement units: petrol/diesel in L, CNG in kg if sold.
3. Add tanks and opening physical stock; verify capacity and calibration where dips are used.
4. Add every nozzle with its actual opening totalizer at cutover. Verify product/tank mapping, decimal precision and any reset history.
5. Add manager, accountant and attendants with station-specific permissions. Activate staff accounts and verify access on their own devices.
6. Add credit customers and limits. Agree treatment of pre-existing balances before entry. There is no dedicated opening-balance import in this release; do not fabricate readings or customer receipts to reproduce prior debt.
7. Review the first reading with the owner, including Cash, UPI, Card and Customer credit. A variance must appear in Approvals; marking a notification seen must not approve it.

Start with an agreed parallel verification period, keeping the station's existing records. Reconcile meter volume, calculated sales, cash, UPI, card and credit each day. Confirm book stock against physical measurements, customer balances and pending digital settlements. Owner sign-off on the first reconciled day is the operational go-live gate.

Avoid entering fake transactions into the real workspace for deployment testing. Automated tests use temporary databases; any supervised first-day verification uses actual operational records.

## 5. Android release

The Android client shares the production HTTPS backend. It is a WebView application with the same role permissions and records. The local debug APK is never served in production. A permanently signed 0.3.3 APK is available at `artifacts/pumpledger.apk`; its default server is `https://52.77.43.35`. Installation does not create or host station records. Actual deployment checks are recorded in `artifacts/production/`.

The project signing key/configuration is retained privately outside the repository in `~/.config/pumpledger/android-release/`. Back up this directory securely; never replace this key to update installed copies. Use `npm run android:production -- --configure-server` to rebuild the configurable release, or `PUMP_PUBLIC_URL=https://YOUR_DOMAIN npm run android:production` to embed the final origin. [Android app signing](https://developer.android.com/studio/publish/app-signing).

Alternatively, use an existing private signing configuration by supplying these environment variables locally without committing them:

```text
PUMP_PUBLIC_URL=https://YOUR_DOMAIN
PUMP_ANDROID_KEYSTORE=/absolute/private/permanent-signing.jks
PUMP_ANDROID_STORE_PASSWORD=<private>
PUMP_ANDROID_KEY_ALIAS=<release alias>
PUMP_ANDROID_KEY_PASSWORD=<private>
```

Run `npm run android:release` with a configured domain, or add `-- --configure-server` to use the existing first-launch Server screen. Confirm release lint and APK signature with Android SDK `apksigner verify --verbose artifacts/pumpledger.apk`. Confirm package `com.pumpledger.app`, disabled debugging and disabled cleartext traffic. The permanent signing key is required for updates. The temporary QA APK generated by `scripts/android-release-smoke.mjs` is deleted and cannot be distributed.

Copy the verified release to `/var/lib/pumpledger/android/pumpledger.apk`, set owner `pumpledger:pumpledger` and mode 600, add `PUMP_ANDROID_APK` to the production environment and restart the service. Authenticated staff can then download it from `/mobile`. Pilot distribution can be direct; Google Play publication, store disclosures and production-track approval are separate work.

Verify sign-in, manager reading entry, owner notification/approval and reconnection on the friend's actual phone over mobile data. The interface retains bounded drafts/queued operations, but there is no service-worker offline shell and evidence uploads require connectivity. Do not rely on completely offline startup.

## 6. Backups, monitoring and recovery

`pumpledger-backup.timer` performs an hourly consistent SQLite backup using `VACUUM INTO`, verifies integrity, compresses it, computes SHA-256 and uploads both files to private S3. Evidence is stored in SQLite and included. A successful upload writes a local heartbeat. Local scheduled copies are pruned after two days; S3 retention is controlled by its lifecycle. Keep enough disk headroom for the live database, WAL, a consistent copy, compression and pre-restore rescue copy.

Target recovery-point window: approximately one hour **while backups succeed**. A recovery-time target is not promised until the actual-host restoration drill is timed. The monitor reports HTTPS/application health, disk use and backup age every five minutes. It raises unhealthy status when disk usage reaches 80% or the last successful backup is over two hours old.

Inspect on the server:

```sh
sudo systemctl status pumpledger caddy
sudo systemctl list-timers 'pumpledger-*'
sudo journalctl -u pumpledger --since '1 hour ago'
sudo journalctl -u pumpledger-backup --since '1 day ago'
sudo journalctl -u pumpledger-monitor --since '1 hour ago'
```

The application role can upload backups but cannot retrieve or delete them. Recovery requires an authorized administrator with separate S3 read access. Do not make the backup bucket public or add static AWS credentials to the app.

Restore drill: first use a separate non-public recovery host and downloaded backup. Retrieve `.sqlite.gz` and its `.sha256` through an authorized administrator, verify with `sha256sum --check`, decompress to a private file, then run `node scripts/check-backup.mjs BACKUP.sqlite --require-owner`. Test owner login, latest meter totals, pending/approved records, customer balances and evidence after restoration. Record elapsed time and confirmed backup timestamp.

Real restoration is a controlled maintenance operation because it replaces current operational data. Stop station entry, document the recovery point and obtain the station owner's decision before recovery. The administrative helper is:

```sh
sudo bash /opt/pumpledger/current/deploy/ec2/restore.sh \
  /absolute/private/verified-backup.sqlite RESTORE
```

It stops writers and backup timers, retains a verified pre-restore rescue copy, revokes restored sessions and unused password links, then replaces the database and restarts services. Everyone must sign in again. If an operation fails, inspect its error and systemd status before reopening station entry; the helper does not silently discard its rescue copy.

For owner recovery, run the CLI on the server with its production environment loaded and `--recover-owner OWNER_EMAIL --activation-file NEW_PRIVATE_ABSOLUTE_FILE`. It revokes prior owner sessions and unused links; no station records change. Retrieve the new link privately. Existing files cannot be overwritten by the CLI.

## Deployment acceptance

The pilot is live only after these checks pass on the actual target:

- HTTPS certificate is publicly trusted, renewals are enabled, HTTP redirects to HTTPS, and port 3000 is inaccessible externally.
- `npm run production:check -- https://YOUR_DOMAIN` passes public health, headers, closed registration and unauthenticated API rejection.
- Owner activation and staff access work; no local demo/sample workspace appears.
- Web and a permanently signed Android release use the same station records.
- Real readings and four-channel collections persist through a service restart; variance approvals are restricted to the owner and accounting gates work.
- The first hourly backup is visible in private S3 with its checksum, monitoring metrics arrive, and alarm delivery is tested.
- A separate-host recovery drill restores the latest approved/queued records and evidence, with old sessions rejected.
- The station owner signs off actual opening stock/meters, rates, roles, customer balances and the first daily reconciliation.

This release records collections manually and supports statement imports and accounting exports. Payment gateways, automatic SMS/email, direct Tally/Zoho posting, MFA, high availability and fully offline Android operation are not connected. Decide whether the one-station pilot needs any of these before expanding rollout.

## SSM deployment and IP HTTPS

The Fairdeal project uses SSM administration and a trusted certificate on a reserved Elastic IP. PumpLedger provides the same deployment option without an SSH key or launch domain. Leave `Domain`, `KeyName` and `AdminSshCidr` blank in the dedicated CloudFormation stack. Only ports 80 and 443 are exposed; the application listens on loopback.

After the stack reaches `CREATE_COMPLETE` and its SSM agent is online:

```sh
AWS_REGION=YOUR_REGION npm run production:deploy:ssm -- pumpledger-pilot-YYYYMMDD
```

This first-deployment command checks the AWS account, stack outputs, instance product tag and reserved address. It uploads a checksummed source archive to private S3, then submits an SSM installation command. It refuses to reinitialize a server with an existing station database. Deployment inventory and command payloads remain under `~/.config/pumpledger/deployment/`; they must not be published.

`install-ip-https.sh` uses Certbot 5.4 and nginx. Let’s Encrypt IP certificates require the short-lived profile; the renewal timer runs twice daily and reloads nginx after renewal. Certificate behavior follows [Let’s Encrypt’s Certbot IP guidance](https://letsencrypt.org/2026/03/11/shorter-certs-certbot). Access logging is disabled so activation query strings do not enter proxy access logs.

For private administrative commands on the inventoried instance:

```sh
node scripts/ssm-command.mjs /absolute/path/reviewed-command.sh
```

Inspect the returned command ID with `aws ssm get-command-invocation` in the inventory's region. Never print activation tokens, signing configuration or passwords in command output. Retrieve the private owner activation file through an administrator-controlled private channel. A pilot activation link is valid for 24 hours and used once; the owner sets their own password. Normal staff activation links retain their existing shorter expiry.

`live-pilot-smoke.ts` and `live-android-smoke.ts` verify the deployed server and permanently signed APK against the same empty pilot station. They use a temporary owner password held privately, create no operational entries and require a new owner recovery link after validation. Recovery revokes these QA sessions. Domain/workflow tests and local HTTPS production tests separately verify reading calculations, payment variances, approvals and backup restoration with isolated financial fixtures.

The permanent signing key is outside the repository. After assigning the live HTTPS origin, build with `PUMP_PUBLIC_URL=https://RESERVED_IP npm run android:production`, publish the verified APK to the dedicated host and configure `PUMP_ANDROID_APK`. The `/mobile` page then offers the production APK to authenticated users.

import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { inspectDatabase } from './check-backup.mjs';
import { invalidateRestoredSessions } from './invalidate-restored-sessions.mjs';
process.umask(0o077);
const directory = join(homedir(), '.config/pumpledger/deployment');
const deployment = JSON.parse(readFileSync(join(directory, 'deployment.json'), 'utf8'));
const aws = args => execFileSync('aws', [...args, '--region', deployment.region, '--output', 'json'], { encoding: 'utf8' });
assert.equal(JSON.parse(aws(['sts', 'get-caller-identity'])).Account, deployment.account);
const objects = JSON.parse(aws(['s3api', 'list-objects-v2', '--bucket', deployment.BackupBucket, '--prefix', 'pumpledger/'])).Contents ?? [];
const latest = objects.filter(item => /^pumpledger\/pumpledger-\d{8}T\d{6}Z\.sqlite\.gz$/.test(item.Key)).sort((a,b) => a.LastModified.localeCompare(b.LastModified)).at(-1);
assert.ok(latest, 'No uploaded production backup found');
const temporary = mkdtempSync(join(directory, 'recovery-check-'));
const compressed = join(temporary, 'backup.sqlite.gz'), checksum = compressed + '.sha256', database = join(temporary, 'restored.sqlite');
const start = Date.now();
let server;
try {
  for (const [suffix, file] of [['', compressed], ['.sha256', checksum]]) aws(['s3api', 'get-object', '--bucket', deployment.BackupBucket, '--key', latest.Key + suffix, file]);
  const expected = readFileSync(checksum, 'utf8').trim().split(/\s+/)[0];
  assert.match(expected, /^[a-f0-9]{64}$/);
  assert.equal(createHash('sha256').update(readFileSync(compressed)).digest('hex'), expected);
  writeFileSync(database, gunzipSync(readFileSync(compressed)), { mode: 0o600 });
  const contents = inspectDatabase(database);
  assert.equal(contents.tenants, 1);
  assert.equal(contents.owners, 1);
  invalidateRestoredSessions(database);
  server = spawn(process.execPath, ['scripts/serve-production.mjs'], { env: { ...process.env, NODE_ENV: 'production', PUMP_LEDGER_DB: database, PUMP_BUILD_DIR: '.next-build', PUMP_PUBLIC_URL: deployment.StationUrl, PUMP_REGISTRATION_ENABLED: '0', PORT: '3110' }, stdio: 'ignore' });
  let healthy = false;
  for (let attempt = 0; attempt < 45; attempt++) {
    assert.equal(server.exitCode, null, 'Restored backend failed during startup');
    try { if ((await fetch('http://127.0.0.1:3110/api/health')).ok) { healthy = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(healthy, 'Offline recovery copy did not start');
  const login = await fetch('http://127.0.0.1:3110/login');
  assert.ok(login.ok && (await login.text()).includes('Sign in'));
  writeFileSync('artifacts/production/live-backup-validation.json', JSON.stringify({ passed: true, bucket: deployment.BackupBucket, key: latest.Key, backupAt: latest.LastModified, checksumVerified: true, integrityVerified: true, ...contents, offlineSessionRevocation: true, restoredBackendStarted: true, elapsedMs: Date.now() - start, liveDatabaseReplaced: false, checkedAt: new Date().toISOString() }, null, 2));
  console.log('Actual private S3 backup verified; isolated recovery copy booted successfully. Live station data was not replaced.');
} finally {
  if (server && server.exitCode === null) { const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill('SIGTERM'); await stopped; }
  rmSync(temporary, { recursive: true, force: true });
}

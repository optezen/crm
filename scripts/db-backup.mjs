// Nightly database backup: pg_dump (custom format, compressed) → private R2 bucket, keeping the last N days.
//   DATABASE_URL=... R2_ACCOUNT_ID=... R2_BACKUP_ACCESS_KEY_ID=... R2_BACKUP_SECRET_ACCESS_KEY=... R2_BACKUP_BUCKET=optezen-backups node scripts/db-backup.mjs
// Optional: BACKUP_KEEP_DAYS (default 14), --dry-run (dump to a local file, no upload). Never prints secrets or the connection string.
// Restore: download the .dump from R2, then  pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" file.dump
import { spawn } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AwsClient } from 'aws4fetch';

const env = process.env, dry = process.argv.includes('--dry-run');
const die = (m) => { console.error(`backup: ${m}`); process.exit(1); };
if (!env.DATABASE_URL) die('DATABASE_URL is not set.');
const keepDays = Math.max(1, Number(env.BACKUP_KEEP_DAYS) || 14);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(tmpdir(), `optezen-${stamp}.dump`);

await new Promise((resolve, reject) => {
  // --no-owner/--no-privileges: restorable into a fresh project; Supabase-managed schemas are excluded.
  const p = spawn('pg_dump', ['--format=custom', '--compress=9', '--no-owner', '--no-privileges', '--exclude-schema=storage', '--exclude-schema=supabase_functions', '--exclude-schema=realtime', '--file', file, env.DATABASE_URL], { stdio: ['ignore', 'inherit', 'pipe'] });
  let err = ''; p.stderr.on('data', d => { err += d; });
  p.on('error', reject);
  p.on('close', code => code === 0 ? resolve() : reject(new Error(`pg_dump exited ${code}: ${err.replaceAll(env.DATABASE_URL, '<db>').slice(-500)}`)));
}).catch(e => die(e.message));

const size = (await stat(file)).size;
if (size < 1024) die(`dump is suspiciously small (${size} bytes).`);
console.log(`backup: dump ok (${(size / 1048576).toFixed(1)} MB)`);
if (dry) { console.log(`backup: dry run, file kept at ${file}`); process.exit(0); }

const { R2_ACCOUNT_ID: account, R2_BACKUP_ACCESS_KEY_ID: id, R2_BACKUP_SECRET_ACCESS_KEY: secret, R2_BACKUP_BUCKET: bucket } = env;
if (!account || !id || !secret || !bucket) die('R2 backup credentials are not set.');
const r2 = new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: 's3', region: 'auto' });
const base = `https://${account}.r2.cloudflarestorage.com/${bucket}`;
const key = `db/${stamp.slice(0, 4)}/${stamp.slice(5, 7)}/optezen-${stamp}.dump`;

const put = await r2.fetch(`${base}/${key}`, { method: 'PUT', body: await readFile(file), headers: { 'content-type': 'application/octet-stream' } });
if (!put.ok) die(`upload failed (${put.status}).`);
await rm(file, { force: true });
console.log(`backup: uploaded ${key}`);

// Retention: delete db/ objects older than keepDays, but never the newest few.
const list = await r2.fetch(`${base}?list-type=2&prefix=db/&max-keys=1000`);
if (!list.ok) die(`list failed (${list.status}); backup itself is uploaded.`);
const xml = await list.text();
const objects = [...xml.matchAll(/<Contents>[\s\S]*?<Key>([^<]+)<\/Key>[\s\S]*?<LastModified>([^<]+)<\/LastModified>[\s\S]*?<\/Contents>/g)].map(m => ({ key: m[1], at: Date.parse(m[2]) })).sort((a, b) => b.at - a.at);
const cutoff = Date.now() - keepDays * 86_400_000;
const old = objects.slice(3).filter(o => o.at < cutoff);
for (const o of old) { const d = await r2.fetch(`${base}/${o.key.split('/').map(encodeURIComponent).join('/')}`, { method: 'DELETE' }); if (!d.ok && d.status !== 404) console.error(`backup: could not delete an old backup (${d.status}).`); }
console.log(`backup: done, ${objects.length - old.length} kept, ${old.length} pruned`);

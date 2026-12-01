import { spawnSync } from 'node:child_process';
import { open, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { maxOpinionBatchBytes, normalizeOpinionRows, opinionUpsert } from '../src/server/kol-opinion-api.ts';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const [path, mode, ...extra] = process.argv.slice(2);
if (!path || extra.length || (mode !== undefined && mode !== '--write')) {
  throw new Error('Usage: node scripts/kol-opinions-sync.mjs batch.json [--write]');
}

const file = await open(path);
let rows;
try {
  const bytes = Buffer.alloc(maxOpinionBatchBytes + 1);
  // Handle short reads without unbounded buffering.
  let size = 0;
  while (size < bytes.length) {
    const { bytesRead } = await file.read(bytes, size, bytes.length - size, null);
    if (!bytesRead) break;
    size += bytesRead;
  }
  if (size > maxOpinionBatchBytes) throw new Error('Batch exceeds 20 KB');
  const batch = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  if (!batch || batch.version !== 1 || Object.keys(batch).some(key => !['version', 'dryRun', 'opinions'].includes(key)) ||
      (batch.dryRun !== undefined && typeof batch.dryRun !== 'boolean')) throw new Error('Invalid batch');
  if (mode === '--write' && batch.dryRun === true) throw new Error('Remove dryRun: true before writing');
  const accounts = await fetch('https://trendbeak.com/api/opinions/accounts', {
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!accounts.ok) throw new Error('Trendbeak KOL account pool unavailable');
  const pool = (await accounts.json()).accounts;
  if (!Array.isArray(pool) || pool.length > 100 || pool.some(account =>
    !/^[a-z0-9_]{1,15}$/.test(account?.handle ?? '') || typeof account.displayName !== 'string')) {
    throw new Error('Invalid Trendbeak KOL account pool');
  }
  rows = normalizeOpinionRows(batch.opinions, Date.now(), new Map(pool.map(account => [account.handle, account.displayName])));
} finally {
  await file.close();
}

if (mode !== '--write' || !rows.length) {
  console.log(JSON.stringify({ accepted: rows.length, updated: 0, dryRun: mode !== '--write' }));
} else {
  if (!/^[a-f0-9]{32}$/.test(process.env.CLOUDFLARE_ACCOUNT_ID ?? '')) {
    throw new Error('Set the existing Trendbeak CLOUDFLARE_ACCOUNT_ID before writing');
  }
  // Encode text as SQLite hex literals so input cannot change the SQL structure.
  const sqlText = value => `CAST(X'${Buffer.from(value).toString('hex')}' AS TEXT)`;
  const sql = rows.map(row => {
    const values = [sqlText(row.scope), sqlText(row.subject), sqlText(row.horizon), sqlText(row.author), Date.parse(row.postedAt), sqlText(JSON.stringify(row))];
    let i = 0;
    return opinionUpsert.replaceAll('?', () => values[i++]) + ';';
  }).join('\n');
  const temp = await mkdtemp(join(tmpdir(), 'trendbeak-opinions-'));
  try {
    const sqlFile = join(temp, 'update.sql');
    await writeFile(sqlFile, sql, { mode: 0o600 });
    const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'SENTIMENT_DB', '--remote', '--file', sqlFile, '--yes'], {
      cwd, stdio: 'inherit',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_WRITE_LOGS: 'false' },
    });
    if (result.error || result.status !== 0) throw new Error('D1 update failed');
    console.log(JSON.stringify({ accepted: rows.length, dryRun: false }));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

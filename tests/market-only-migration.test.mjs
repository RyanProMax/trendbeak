import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
test('retire standalone stock rows without altering index or valuation data',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync('migrations/0003_market_snapshot.sql','utf8'));
    const rows={'US/NVDA':{instrument:{kind:'stock'}},'CN/600519.SS':{instrument:{kind:'stock'}},'CN/000300.SS':{instrument:{kind:'index'}},'US/^IXIC':{instrument:{kind:'index'}},'US/^GSPC':{instrument:{kind:'index'}},'valuation/US/XLF':{instrument:{kind:'stock'}},'overview/CN':{}};
    for(const [key,view] of Object.entries(rows)) db.prepare('INSERT INTO market_snapshot VALUES(?,?,?)').run(key,JSON.stringify({view}),'2026-11-29');
    const sql=readFileSync('migrations/0005_remove_stock_snapshots.sql','utf8');
    db.exec(sql);db.exec(sql);
    assert.deepEqual(db.prepare('SELECT key FROM market_snapshot ORDER BY key').all().map(r=>r.key),['CN/000300.SS','US/^GSPC','US/^IXIC','overview/CN','valuation/US/XLF']);
  } finally { db.close(); }
});

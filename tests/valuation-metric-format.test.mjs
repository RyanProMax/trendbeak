import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {valuationMetric} from '../src/lib/market-format.ts';
test('display valuation multiples and ranks without confusing missing values and zero ranks', () => {
  assert.equal(valuationMetric(1.8259, 0.3846), '1.83× (0.4%)');
  assert.equal(valuationMetric(1.1785, 0), '1.18× (0.0%)');
  assert.equal(valuationMetric(null, 50), '— (50.0%)');
});

test('lazy valuation bundle does not restart the client hydration entry', async () => {
  const dir = new URL('../dist/static/chunks/', import.meta.url);
  const chart = (await readdir(dir)).find(name => name.startsWith('valuation-scatter-'));
  assert.ok(chart);
  assert.doesNotMatch(await readFile(new URL(chart, dir), 'utf8'), /["']\.\.\/client\.js["']/);
});

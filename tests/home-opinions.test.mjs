import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { prepareOpinions } from '../scripts/kol-opinions.mjs';
import worker from '../dist/_worker.js';

test('homepage provides the complete prepared opinion snapshot without loading a second page or the old radar', async () => {
  const url = 'https://trendbeak.com';
  const context = { waitUntil() {} };
  const expected = prepareOpinions(JSON.parse(await readFile('data/kol-opinions.json','utf8')));
  const response = await worker.fetch(new Request(url+'/'), undefined, context);
  assert.equal(response.status,200);
  const doc = new JSDOM(await response.text()).window.document;
  const home = doc.querySelector('main #opinions');
  assert.ok(home);
  assert.deepEqual(JSON.parse(doc.querySelector('#trendbeak-data').textContent).opinions,expected);
  assert.equal(home.querySelectorAll('.opinion-group').length,expected.groups.length);
  const disclosureRows = [...home.querySelectorAll('details.opinion-group')];
  assert.ok(disclosureRows.every(row => !row.open && row.firstElementChild.tagName === 'SUMMARY'));
  assert.equal(home.querySelectorAll('.opinion-bar[aria-hidden="true"]').length, expected.groups.filter(g => g.latestAuthorCounts.some(Boolean)).length);
  assert.deepEqual(disclosureRows.map(row => [...row.querySelectorAll('.opinion-counts b')].map(p => Number(p.textContent))),
    expected.groups.map(g => g.latestAuthorCounts.filter(count => count > 0)));
  assert.deepEqual(disclosureRows.map(row => [...row.querySelectorAll('.opinion-bar > span')].map(p => Number(p.style.flexGrow))),
    expected.groups.map(g => g.latestAuthorCounts.filter(count => count > 0)));
  assert.ok(disclosureRows.every(row => !/短期|中期|长期|未注明/.test(row.querySelector('summary').textContent)));
  assert.ok([...home.querySelectorAll('.opinion-meta')].every(meta => meta.childElementCount === 3));
  assert.equal(doc.querySelector('body > footer.site-disclaimer')?.textContent, '仅供学习用途，不作商业行为。');
  const links = [...home.querySelectorAll('a[href^="https://x.com/"]')].map(a=>a.getAttribute('href'));
  assert.deepEqual(links,expected.groups.flatMap(g=>g.opinions.map(o=>o.url)));
  const rows = expected.groups.flatMap(g => g.opinions);
  assert.deepEqual([...home.querySelectorAll('.opinion-meta strong')].map(name => name.textContent), rows.map(row => row.displayName));
  assert.ok(!home.textContent.includes('@ArtofSpecuycky'));
  assert.equal(doc.querySelector('[data-panel="sentiment"], .six-factor-graphic, a[href="/opinions"]'),null);
  assert.equal((await worker.fetch(new Request(url+'/opinions'),undefined,context)).status,404);
});

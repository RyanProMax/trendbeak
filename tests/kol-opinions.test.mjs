import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareOpinions } from '../scripts/kol-opinions.mjs';

const row = { scope: '板块', subject: '半导体', author: 'iiiinvest', direction: '多', horizon: '短期', summary: '示例', postedAt: '2026-11-28T08:00:00Z', url: 'https://x.com/iiiinvest/status/12345' };
const asOf = '2026-11-29T09:00:00Z';
test('an empty snapshot has no inventory or fabricated as-of date', () => {
  assert.deepEqual(prepareOpinions({ asOf: null, opinions: [] }), { asOf: null, groups: [] });
});
test('counts a distinct author once per market or sector using their latest statement', () => {
  const newer = { ...row, author: 'IIIINVEST', direction: '空', postedAt: '2026-11-29T08:00:00Z', url: 'https://x.com/IIIINVEST/status/12346' };
  const { groups } = prepareOpinions({ asOf, opinions: [newer, { ...row, scope: '大盘', subject: '纳指', horizon: '长期' }, row, newer] });
  assert.deepEqual(groups.map(g => [g.subject, g.counts]), [['纳指', [1, 0, 0]], ['半导体', [0, 1, 0]]]);
  assert.deepEqual(groups.map(g => g.opinions[0].displayName), ['电鱼哥', '电鱼哥']);
});
test('requires matching public X evidence and refuses invalid dates and ties', () => {
  for (const invalid of [{ ...row, url: 'https://example.com/iiiinvest/status/12345' }, { ...row, author: 'someone' },
      { ...row, postedAt: '2026-11-31T08:00:00Z' }, { ...row, postedAt: '2026-11-29T10:00:00Z' }, { ...row, subject: '<script>' }, { ...row, scope: '个股', subject: '英伟达' }]) {
    assert.throws(() => prepareOpinions({ asOf, opinions: [invalid] }));
  }
  assert.throws(() => prepareOpinions({ asOf, opinions: [row, { ...row, direction: '空' }] }));
});

test('accepts the documented archive URLs and rejects lookalikes', () => {
  const archive = 'https://www.trackserenity.com/posts/2026-11-28';
  const supported = { ...row, author: 'aleabitoreddit', url: 'https://x.com/aleabitoreddit/status/12345', archive };
  assert.equal(prepareOpinions({ asOf, opinions: [supported] }).groups[0].opinions[0].archive, archive);
  for (const url of [archive + '?ref=abc', archive.replace('28', '29'), archive.replace('.com/', '.com.evil.test/'), [archive]]) {
    assert.throws(() => prepareOpinions({ asOf, opinions: [{ ...supported, archive: url }] }));
  }
});

test('direction needs three authors and an absolute majority within one known horizon',()=>{
  const vote=(author,direction,horizon='短期',postedAt=row.postedAt)=>({...row,author,direction,horizon,postedAt,url:'https://x.com/'+author+'/status/12345'});
  const calc=opinions=>prepareOpinions({asOf,opinions}).groups[0].byHorizon;
  const a=vote('iiiinvest','多'),b=vote('cc235169','多'),c=vote('aleabitoreddit','中性');
  assert.deepEqual(calc([a,b]),[{horizon:'短期',counts:[2,0,0],consensus:null}]);
  assert.deepEqual(calc([a,b,c]),[{horizon:'短期',counts:[2,0,1],consensus:'偏多'}]);
  assert.equal(calc([a,b,c,vote('xiaomustock','空')])[0].consensus,'多空分歧');
  assert.equal(calc([{...a,direction:'空'},{...b,direction:'空'},c])[0].consensus,'偏空');
  assert.equal(calc([a,b,c].map(v=>({...v,horizon:'未注明'})))[0].consensus,null);
  assert.deepEqual(calc([a,b,c,vote('iiiInvest','空','长期'),vote('IIIINVEST','中性','短期','2026-11-29T03:00:00Z')]),[
    {horizon:'短期',counts:[1,0,2],consensus:null},{horizon:'长期',counts:[0,1,0],consensus:null}]);
});

test('each author casts one latest vote per subject across horizons, with no vote for simultaneous conflict', () => {
  const older = { ...row, direction: '多' };
  const recent = { ...row, author: 'IIIINVEST', horizon: '长期', direction: '空', postedAt: '2026-11-29T08:00:00Z' };
  const neutral = { ...row, author: 'cc235169', url: 'https://x.com/cc235169/status/12345', direction: '中性' };
  const latestCounts = opinions => prepareOpinions({asOf, opinions}).groups[0].latestAuthorCounts;
  assert.deepEqual(latestCounts([older, recent, neutral]), [0, 1, 1]);
  assert.deepEqual(latestCounts([older, recent, neutral, { ...recent, horizon: '中期' }]), [0, 1, 1]);
  assert.deepEqual(latestCounts([older, recent, neutral, { ...recent, horizon: '中期', direction: '多' }]), [0, 0, 1]);
});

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

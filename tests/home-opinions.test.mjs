import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { prepareOpinions } from '../scripts/kol-opinions.mjs';
import { opinionsByAuthor, sides } from '../src/lib/opinions-by-author.ts';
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
  const authors = opinionsByAuthor(expected.groups);
  const disclosure = home.querySelector('section[data-panel="opinions"]');
  const summary = disclosure.querySelector('.panel-heading');
  const toggle = summary.querySelector('h2 > button');
  const panel = disclosure.querySelector('.panel-body');
  assert.equal(toggle.textContent, '博主观点');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.getAttribute('aria-controls'), panel.id);
  assert.equal(toggle.lastElementChild.tagName, 'svg');
  assert.equal(panel.getAttribute('data-collapsed'), 'false');
  assert.ok(!panel.hasAttribute('inert'));
  assert.equal(home.querySelectorAll('.opinion-bar[aria-hidden="true"]').length, 1);
  assert.equal(summary.querySelector('.opinion-author'), null);
  const counts = sides.map(side => authors.filter(author=>author.vote === side).length);
  assert.deepEqual(counts, [3, 1]);
  assert.deepEqual([...summary.querySelectorAll('.opinion-counts b')].map(p => Number(p.textContent)), counts);
  assert.deepEqual([...summary.querySelectorAll('.opinion-bar > span')].map(p => Number(p.style.flexGrow)), counts.filter(Boolean));
  assert.ok(!/短期|中期|长期|未注明/.test(summary.textContent));
  assert.equal(disclosure.querySelectorAll('.opinion-person').length,authors.length);
  for (const [index, side] of sides.entries()) {
    assert.deepEqual(
      [...disclosure.querySelectorAll(`[data-lane="${index}"] .opinion-author > span:last-child`)].map(el=>el.textContent),
      authors.filter(author=>author.vote === side).map(author=>author.name)
    );
  }
  assert.equal(disclosure.querySelector('[data-lane="1"] .opinion-person .opinion-author > span:last-child').textContent, 'Art of Speculation');
  assert.equal(disclosure.querySelector('[data-lane="mixed"]'), null);
  assert.ok(disclosure.querySelector('img[src="/opinion-avatars/aleabitoreddit-profile.jpg"]'));

  for (const person of disclosure.querySelectorAll('.opinion-person')) {
    assert.equal(person.querySelectorAll('.opinion-author').length,1);
    assert.ok(person.querySelector('.opinion-author > .opinion-avatar[aria-hidden="true"]'));
    const entries = [...person.querySelectorAll('.opinion-timeline > li')];
    assert.ok(entries.every(li=>li.matches('.opinion-card[data-stance]') &&
      li.querySelector('.opinion-meta > time + strong')));
    const times = entries.map(li=>li.querySelector('time').dateTime);
    assert.deepEqual(times, times.toSorted((a,b)=>Date.parse(b)-Date.parse(a)));
  }
  const electricFish = [...disclosure.querySelectorAll('.opinion-person')].find(person=>person.querySelector('.opinion-author > span:last-child').textContent === '电鱼哥');
  assert.equal(electricFish.querySelector('.opinion-avatar img').getAttribute('src'),'/opinion-avatars/iiiinvest.jpg');
  assert.deepEqual([...electricFish.querySelectorAll('.opinion-meta strong')].map(topic=>topic.textContent), ['半导体', '纳指']);
  assert.equal(doc.querySelector('body > footer.site-disclaimer')?.textContent, '仅供学习用途，不作商业行为。');
  const links = [...home.querySelectorAll('a')];
  const displayed = [...sides, null].flatMap(side => authors.filter(author=>author.vote === side));
  const rows = displayed.flatMap(author => author.topics.flatMap(topic => topic.stances.map(opinion => ({subject:topic.subject, ...opinion})))
    .sort((a,b)=>Date.parse(b.postedAt)-Date.parse(a.postedAt)));
  assert.deepEqual(links.map(link => [link.getAttribute('href'), link.textContent]), rows.map(row => [row.url, row.summary]));
  assert.ok(links.every(link => link.matches('p > .opinion-source') &&
    link.lastElementChild.matches('.opinion-source-tail') &&
    link.lastElementChild.lastElementChild.matches('svg.opinion-source-icon[aria-hidden="true"]')));
  assert.ok(links.every(link => link.querySelector('svg.lucide-external-link')));
  assert.deepEqual([...home.querySelectorAll('.opinion-timeline time')].map(time=>time.dateTime), rows.map(row => row.postedAt));
  assert.equal(home.querySelectorAll('.opinion-meta > [data-side]').length, 0);
  assert.deepEqual([...home.querySelectorAll('.opinion-card')].map(card => Number(card.dataset.stance)), rows.map(row => sides.indexOf(row.direction)));
  assert.ok(!home.textContent.includes('公开存档'));
  assert.ok(!home.textContent.includes('中性'));
  assert.deepEqual([...home.querySelectorAll('.opinion-author > span:last-child')].map(name => name.textContent), displayed.map(author => author.name));
  assert.deepEqual([...home.querySelectorAll('.opinion-meta strong')].map(name => name.textContent), rows.map(row => row.subject));
  assert.ok(!home.textContent.includes('@ArtofSpecuycky'));
  assert.equal(doc.querySelector('[data-panel="sentiment"], .six-factor-graphic, a[href="/opinions"]'),null);
  assert.equal((await worker.fetch(new Request(url+'/opinions'),undefined,context)).status,404);
});

test('Cloudflare serves opinion avatars as static assets', async () => {
  const routes = JSON.parse(await readFile('dist/_routes.json','utf8'));
  assert.ok(routes.exclude.includes('/opinion-avatars/*'));
  const image = await readFile('dist/opinion-avatars/iiiinvest.jpg');
  assert.deepEqual([...image.subarray(0,3)], [255,216,255]);
});

test('one vote per normalized author from the newest opinion across all topics, without suppressing details', () => {
  const opinion=(author, direction, day, horizon='短期') => ({
    author, displayName:author.toLowerCase() === 'iiiinvest' ? '电鱼哥' : author.toLowerCase(),
    direction, summary:'内容', postedAt:`2026-11-${day}T01:00:00Z`,
    url:`https://x.com/${author}/status/12345${day}`, horizon,
  });
  const old=opinion('iiiinvest','空','26','长期');
  const current=opinion(old.author.toUpperCase(),'多','29');
  const conflict=opinion('iiiinvest','空','29','中期');
  const authors=opinionsByAuthor([
    {scope:'大盘',subject:'纳指',opinions:[old,current]},
    {scope:'板块',subject:'半导体',opinions:[opinion('iiiinvest','多','27'),opinion('iiiinvest','空','28')]},
    {scope:'板块',subject:'存储',opinions:[current,conflict,current]},
    {scope:'板块',subject:'AI 科技',opinions:[opinion('iiiinvest','中性','27'),opinion('aleabitoreddit','空','28'),opinion('neutral','中性','26'),opinion('agree','中性','30')]},
    {scope:'大盘',subject:'恒生',opinions:[opinion('ALEABITOREDDIT','多','27'),opinion('agree','多','26'),opinion('mixed','空','25')]},
    {scope:'板块',subject:'红利',opinions:[opinion('agree','多','26'),opinion('mixed','多','25'),opinion('aleabitoreddit','中性','28')]},

  ]);
  assert.deepEqual(Object.fromEntries(authors.map(a=>[a.id,a.vote])),
    {iiiinvest:null,aleabitoreddit:'空',agree:'多',mixed:null});
  assert.deepEqual(authors[0].topics.map(topic=>[topic.subject,topic.stances.map(row=>row.direction)]),[
    ['纳指',['多']],['存储',['多','空']],['半导体',['空']],
  ]);
});

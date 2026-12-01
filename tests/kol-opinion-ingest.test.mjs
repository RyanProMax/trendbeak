import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {publicOpinions,submitOpinions} from '../src/server/kol-opinion-api.ts';

import {publicAccounts,publicAvatar,submitAvatar} from '../src/server/kol-accounts.ts';

const now=Date.parse('2026-11-30T05:00:00Z');
const token='a'.repeat(43);
function dbFixture() {
  const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0004_kol_opinions.sql',import.meta.url),'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0006_opinion_horizons.sql',import.meta.url),'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0007_kol_accounts.sql',import.meta.url),'utf8'));
  return {prepare(query){const stmt=sql.prepare(query);const all=(...args)=>({results:stmt.all(...args)});return {all,bind(...args){
    return {run(){return {meta:{changes:stmt.run(...args.map(arg=>arg instanceof ArrayBuffer?new Uint8Array(arg):arg)).changes}}},all(){return all(...args)},first(){return stmt.get(...args)??null}};
  }}},async batch(stmts){return stmts.map(s=>s.run());},count(){return sql.prepare('SELECT count(*) AS n FROM kol_opinion_latest').get().n;}};
}
function opinion(hours=1, extra={}) {
  const timestamp=now-hours*3_600_000;
  const id=(BigInt(timestamp-1288834974657)<<22n)+6n;
  return {scope:'大盘',subject:'纳指',author:'cc235169',direction:'多',summary:'认为短期反弹有望延续。',horizon:'短期',postedAt:new Date(timestamp).toISOString(),url:'https://x.com/cc235169/status/'+id,...extra};
}
function request(opinions=[opinion()],{auth=token,dryRun=false,host='https://trendbeak.com',type='application/json'}={}) {
  return new Request(host+'/api/opinions/ingest',{method:'POST',headers:{'Content-Type':type,Authorization:'Bearer '+auth},
    body:JSON.stringify({version:1,dryRun,opinions})});
}
test('ingestion fails closed on unconfigured, unauthenticated or preview requests',async()=>{
  const db=dbFixture();
  assert.equal((await submitOpinions(request(),db,undefined,now)).status,503);
  assert.equal((await submitOpinions(request([],{auth:'b'.repeat(43)}),db,token,now)).status,401);
  assert.equal((await submitOpinions(request([],{host:'https://preview.trendbeak.pages.dev'}),db,token,now)).status,404);
  assert.equal((await submitOpinions(request([],{type:'text/plain'}),db,token,now)).status,415);
  assert.equal(db.count(),0);
});
test('dry run, idempotency, old observations and an updated public vote',async()=>{
  const db=dbFixture();
  const submit=async (items,opts)=> (await submitOpinions(request(items,opts),db,token,now)).json();
  assert.deepEqual(await submit([opinion()],{dryRun:true}),{accepted:1,updated:0,dryRun:true});
  assert.equal(db.count(),0);
  assert.equal((await submit([opinion(2),opinion(1)])).updated,1);
  assert.equal((await submit([opinion(3)])).updated,0);
  assert.equal((await submit([opinion(1)])).updated,0);
  assert.equal((await submit([opinion(0.5,{direction:'空'})])).updated,1);
  assert.equal(db.count(),1);
  const res=await publicOpinions(db,now);
  assert.equal(res.status,200);
  const {data}=await res.json(), group=data.groups.find(x=>x.subject==='纳指');
  assert.equal(group.opinions[0].displayName,'Mikasa');
  assert.equal(group.opinions[0].direction,'空');
  assert.ok(group.opinions.some(o=>o.author==='iiiinvest'),'keep baseline author opinions');
  assert.equal((await (await publicOpinions(db,now+16*86_400_000)).json()).data.groups.length,0);
});
test('reject an entire batch with a forged source, changed timestamp, unknown topic or oversized body',async()=>{
  const db=dbFixture();
  for(const invalid of [
    opinion(1,{author:'unknown'}),opinion(1,{postedAt:new Date(now).toISOString()}),
    opinion(100),opinion(1,{subject:'英伟达'}),opinion(1,{summary:'<script>no</script>'}),opinion(1,{archive:'https://example.com'}),
  ]) assert.equal((await submitOpinions(request([opinion(),invalid]),db,token,now)).status,400);
  assert.equal((await submitOpinions(request([opinion(1,{summary:'a'.repeat(22_000)})]),db,token,now)).status,413);
  assert.equal(db.count(),0);
});

test('migration retains stored opinions and ingestion keeps the same author in distinct horizons',async()=>{
  const sql=new DatabaseSync(':memory:');
  try {
    sql.exec(readFileSync(new URL('../migrations/0004_kol_opinions.sql',import.meta.url),'utf8'));
    const stored=opinion(2);
    sql.prepare('INSERT INTO kol_opinion_latest VALUES (?, ?, ?, ?, ?)').run(stored.scope,stored.subject,stored.author,Date.parse(stored.postedAt),JSON.stringify(stored));
    sql.exec(readFileSync(new URL('../migrations/0006_opinion_horizons.sql',import.meta.url),'utf8'));
    assert.equal(sql.prepare('SELECT horizon,row_json FROM kol_opinion_latest').get().row_json,JSON.stringify(stored));
    assert.equal(sql.prepare('SELECT horizon FROM kol_opinion_latest').get().horizon,'短期');
  } finally {sql.close();}
  const db=dbFixture(),short=opinion(1),long=opinion(1,{horizon:'长期',direction:'空'});
  assert.equal((await (await submitOpinions(request([short,long]),db,token,now)).json()).updated,2);
  assert.equal((await (await submitOpinions(request([opinion(2,{direction:'空'})]),db,token,now)).json()).updated,0);
  const {data}=await (await publicOpinions(db,now)).json();
  const group=data.groups.find(g=>g.subject==='纳指');
  assert.equal(group.opinions.filter(o=>o.author==='cc235169').length,2);
  assert.deepEqual(group.byHorizon.find(x=>x.horizon==='长期'),{horizon:'长期',counts:[0,1,0],consensus:null});
});

test('account migration preserves avatars and an avatar-only write leaves opinions unchanged',async()=>{
  const db=dbFixture();
  const accounts=async()=> (await (await publicAccounts(db)).json()).accounts;
  const report=async()=> (await (await publicOpinions(db,now)).json()).data;
  const before=await report();
  assert.equal((await accounts()).length,8);
  assert.equal((await accounts()).filter(a=>a.hasAvatar).length,6);
  const serenity=new URL(before.avatars.aleabitoreddit,'https://trendbeak.com').pathname.split('/').pop();
  const saved=await publicAvatar('aleabitoreddit',serenity,db);
  assert.equal(saved.headers.get('content-type'),'image/jpeg');
  const bytes=await saved.arrayBuffer();
  assert.equal(bytes.byteLength,1883);
  assert.deepEqual([...new Uint8Array(bytes).slice(0,3)],[255,216,255]);

  const avatarUrl='https://pbs.twimg.com/profile_images/1453864539720601606/mock_normal.jpg';
  const req=(handle='qinbafrank',url=avatarUrl,auth=token)=>new Request('https://trendbeak.com/api/opinions/avatars',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth},
    body:JSON.stringify({handle,avatarUrl:url}),
  });
  let fetches=0;
  const fetcher=async(url,init)=>{
    fetches++;
    assert.equal(url,avatarUrl);
    assert.equal(init.redirect,'error');
    return new Response(bytes,{headers:{'Content-Type':'image/jpeg'}});
  };
  assert.equal((await submitAvatar(req('unknown'),db,token,fetcher)).status,404);
  assert.equal((await submitAvatar(req('qinbafrank','https://example.com/image.jpg'),db,token,fetcher)).status,400);
  assert.equal((await submitAvatar(req('qinbafrank',avatarUrl,'b'.repeat(43)),db,token,fetcher)).status,401);
  assert.equal(fetches,0);
  assert.deepEqual(await (await submitAvatar(req(),db,token,fetcher)).json(),{updated:true});
  assert.deepEqual(await (await submitAvatar(req(),db,token,fetcher)).json(),{updated:false});
  assert.equal(fetches,1);
  assert.equal((await submitAvatar(req('qinbafrank',avatarUrl.replace('mock','new')),db,token,
    async()=>new Response('<html>bad</html>',{headers:{'Content-Type':'image/jpeg'}}))).status,422);
  assert.equal((await accounts()).find(a=>a.handle==='qinbafrank').avatarUrl,avatarUrl);
  const after=await report();
  assert.equal(after.asOf,before.asOf);
  assert.deepEqual(after.groups,before.groups);
  const newVersion=after.avatars.qinbafrank.split('/').pop();
  assert.deepEqual(await (await publicAvatar('qinbafrank',newVersion,db)).arrayBuffer(),bytes);
  assert.equal((await publicAvatar('qinbafrank','a'.repeat(64),db)).status,404);
});

test('live account pool controls nicknames and which authors are accepted',async()=>{
  const db=dbFixture();
  await db.prepare("UPDATE kol_account SET display_name=? WHERE handle=?").bind('新昵称','cc235169').run();
  assert.equal((await submitOpinions(request(),db,token,now)).status,200);
  const report=(await (await publicOpinions(db,now)).json()).data;
  assert.equal(report.groups.find(g=>g.subject==='纳指').opinions[0].displayName,'新昵称');
  await db.prepare("DELETE FROM kol_account WHERE handle=?").bind('cc235169').run();
  assert.equal((await submitOpinions(request(),db,token,now)).status,400);
});

import baseline from '../../data/kol-opinions.json' with {type:'json'};
import {prepareOpinions} from '../../scripts/kol-opinions.mjs';

const DAY = 86_400_000;
const UPDATE_WINDOW = 3 * DAY;
const DISPLAY_WINDOW = 14 * DAY;
const subjects = {
  '大盘': new Set(['A股','港股','美股','纳指','标普500','沪深300','恒生指数','恒生科技']),
  '板块': new Set(['AI 科技','半导体','存储','算力','云计算','软件','互联网','消费','银行','金融','新能源','汽车','医药','能源','资源','光通信','公用事业','军工','房地产','工业']),
};
type Opinion = {scope:string;subject:string;author:string;direction:string;summary:string;horizon:string;postedAt:string;url:string};
const fields = ['scope','subject','author','direction','summary','horizon','postedAt','url'] as const;
export const maxOpinionBatchBytes = 20_000;
const maxBatch = 24;
export const opinionUpsert='INSERT INTO kol_opinion_latest (scope,subject,horizon,author,posted_ms,row_json) VALUES (?,?,?,?,?,?) ON CONFLICT (scope,subject,horizon,author) DO UPDATE SET posted_ms=excluded.posted_ms,row_json=excluded.row_json WHERE excluded.posted_ms>kol_opinion_latest.posted_ms';
const writeHeaders = {'Cache-Control':'no-store'};
const json = (data:unknown,status=200) => Response.json(data,{status,headers:writeHeaders});

async function authorized(value: string | null, secret: string | undefined) {
  if (!secret || !/^[A-Za-z0-9_-]{32,128}$/.test(secret) || !/^Bearer [A-Za-z0-9_-]{32,128}$/.test(value ?? '')) return false;
  const enc = new TextEncoder();
  const [given, expected] = await Promise.all([value!.slice(7),secret].map(s=>crypto.subtle.digest('SHA-256',enc.encode(s))));
  const a=new Uint8Array(given), b=new Uint8Array(expected); let diff=0;
  for(let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff===0;
}
async function readBody(request:Request) {
  if(Number(request.headers.get('content-length'))>maxOpinionBatchBytes) throw new RangeError();
  const reader=request.body?.getReader(); if(!reader) throw new TypeError();
  let n=0, text='';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  for (;;) {
    const {done,value}=await reader.read(); if(done) break;
    n+=value.length;
    if(n>maxOpinionBatchBytes) { await reader.cancel(); throw new RangeError(); }
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}
export function normalizeOpinionRows(input:unknown, now:number) {
  if (!Array.isArray(input) || input.length>maxBatch) throw new TypeError();
  const newest = new Map<string,Opinion>();
  for(const row of input) {
    if(!row || typeof row!=='object' || Reflect.ownKeys(row).length!==fields.length || fields.some(key=>typeof row[key]!=='string')) throw new TypeError();
    const {author,scope,subject,direction,summary,horizon,postedAt,url}:Opinion=row;
    const canonical = subjects[scope as keyof typeof subjects];
    const id = /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/status\/(\d{18,19})$/.exec(url)?.[1];
    if(!id || !(canonical instanceof Set) || !canonical.has(subject) || /[<>\x00-\x1f]|https?:/i.test(summary)) throw new TypeError();
    const posted=Date.parse(postedAt);
    const real=Number((BigInt(id)>>22n)+1288834974657n);
    if(!Number.isFinite(posted) || Math.abs(posted-real)>1000 || real>now || real<now-UPDATE_WINDOW) throw new TypeError();
    const clean={author:author.toLowerCase(),scope,subject,direction,summary:summary.trim(),horizon,postedAt:new Date(real).toISOString(),url};
    prepareOpinions({asOf:new Date(now).toISOString(),opinions:[clean]});
    const key=[scope,subject,horizon,clean.author].join(':');
    const before=newest.get(key), time=clean.postedAt;
    if(before?.postedAt===time && (before.direction!==direction || before.url!==url || before.summary!==clean.summary)) throw new TypeError();
    if(!before || time>before.postedAt) newest.set(key,clean);
  }
  return [...newest.values()];
}
export async function submitOpinions(request:Request, db?:D1Database, secret?:string, now=Date.now()) {
  if(new URL(request.url).origin!=='https://trendbeak.com') return json({error:'not_found'},404);
  if(!secret || !db) return json({error:'ingest_disabled'},503);
  if(!await authorized(request.headers.get('authorization'),secret)) return json({error:'unauthorized'},401);
  if(request.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json') return json({error:'invalid_content_type'},415);
  let rows:Opinion[], dryRun:boolean;
  try {
    const body=await readBody(request);
    if(!body || body.version!==1 || Object.keys(body).some(k=>!['version','dryRun','opinions'].includes(k)) ||
       typeof body.dryRun!=='boolean') throw new TypeError();
    dryRun=body.dryRun; rows=normalizeOpinionRows(body.opinions,now);
  } catch(error) { return json({error:error instanceof RangeError?'payload_too_large':'invalid_batch'},error instanceof RangeError?413:400); }
  if(dryRun || !rows.length) return json({accepted:rows.length,updated:0,dryRun});
  try {
    const results=await db.batch(rows.map(row=>db.prepare(opinionUpsert).bind(row.scope,row.subject,row.horizon,row.author,Date.parse(row.postedAt),JSON.stringify(row))));
    return json({accepted:rows.length,updated:results.reduce((sum,row)=>sum+(row.meta.changes??0),0),dryRun});
  } catch { return json({error:'store_unavailable'},503); }
}
export async function publicOpinions(db?:D1Database, now=Date.now()) {
  if(!db) return json({error:'store_unavailable'},503);
  try {
    const {results}=await db.prepare('SELECT row_json FROM kol_opinion_latest WHERE posted_ms>=? ORDER BY posted_ms DESC LIMIT 900')
      .bind(now-DISPLAY_WINDOW).all<{row_json:string}>();
    const byKey=new Map<string, Opinion>();
    for(const row of [...baseline.opinions,...results.map(v=>JSON.parse(v.row_json) as Opinion)]) {
      const key=[row.scope,row.subject,row.horizon,row.author.toLowerCase()].join(':');
      if(Date.parse(row.postedAt)>=now-DISPLAY_WINDOW && (!byKey.has(key) || row.postedAt>byKey.get(key)!.postedAt)) byKey.set(key,row);
    }
    const opinions=[...byKey.values()].sort((a,b)=>b.postedAt.localeCompare(a.postedAt));
    const report=prepareOpinions({asOf:opinions[0]?.postedAt??null,opinions});
    return Response.json({data:report},{headers:{'Cache-Control':'public, max-age=30, s-maxage=30'}});
  } catch { return json({error:'store_unavailable'},503); }
}

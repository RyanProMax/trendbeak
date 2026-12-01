import {authorized,readBody} from './kol-ingest-request.ts';

const handlePattern=/^[a-z0-9_]{1,15}$/;
const versionPattern=/^[a-f0-9]{64}$/;
const sourcePattern=/^https:\/\/pbs\.twimg\.com\/profile_images\/\d{5,25}\/[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|webp)$/;
const maxImageBytes=128*1024;
const json=(data:unknown,status=200,cache='no-store')=>Response.json(data,{status,headers:{'Cache-Control':cache}});
type Account={handle:string;display_name:string;avatar_source:string|null;avatar_version:string|null};

export async function readAccounts(db:D1Database) {
  const {results}=await db.prepare('SELECT handle,display_name,avatar_source,avatar_version FROM kol_account ORDER BY handle LIMIT 101').all<Account>();
  if(results.length>100) throw new RangeError('Account pool limit');
  return results;
}
export async function publicAccounts(db?:D1Database) {
  if(!db) return json({error:'store_unavailable'},503);
  try {
    const accounts=(await readAccounts(db)).map(row=>({handle:row.handle,displayName:row.display_name,hasAvatar:!!row.avatar_version,avatarUrl:row.avatar_source}));
    return json({accounts},200,'public, max-age=30, s-maxage=30');
  } catch {return json({error:'store_unavailable'},503);}
}
export async function publicAvatar(handle:string,version:string,db?:D1Database) {
  if(!handlePattern.test(handle)||!versionPattern.test(version)) return json({error:'not_found'},404);
  if(!db) return json({error:'store_unavailable'},503);
  try {
    const row=await db.prepare('SELECT avatar_type,avatar_blob FROM kol_account WHERE handle=? AND avatar_version=?')
      .bind(handle,version).first<{avatar_type:string;avatar_blob:number[]}>();
    if(!row) return json({error:'not_found'},404);
    return new Response(Uint8Array.from(row.avatar_blob),{headers:{
      'Content-Type':row.avatar_type,'X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=31536000, immutable',
    }});
  } catch {return json({error:'store_unavailable'},503);}
}

function imageType(bytes:Uint8Array) {
  if(bytes.length<16) return null;
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255) {
    let end=bytes.length;
    while(end>3&&[9,10,13,32].includes(bytes[end-1])) end--;
    return bytes[end-2]===255&&bytes[end-1]===217?'image/jpeg':null;
  }
  if([137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)) return 'image/png';
  const ascii=(start:number,end:number)=>String.fromCharCode(...bytes.slice(start,end));
  if(ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP') return 'image/webp';
  return null;
}
async function fetchImage(url:string, fetcher:typeof fetch) {
  const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!res.ok||!res.body||Number(res.headers.get('Content-Length'))>maxImageBytes) throw new TypeError();
  const reader=res.body.getReader(), bytes=new Uint8Array(maxImageBytes);
  let length=0;
  for(;;) {
    const {done,value}=await reader.read();
    if(done) break;
    if(length+value.length>maxImageBytes) {await reader.cancel();throw new RangeError();}
    bytes.set(value,length);
    length+=value.length;
  }
  const image=bytes.slice(0,length), type=imageType(image);
  if(!type||res.headers.get('Content-Type')?.split(';')[0]?.trim()!==type) throw new TypeError();
  const version=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',image)),x=>x.toString(16).padStart(2,'0')).join('');
  return {image,type,version};
}

export async function submitAvatar(request:Request,db?:D1Database,secret?:string,fetcher=fetch) {
  if(new URL(request.url).origin!=='https://trendbeak.com') return json({error:'not_found'},404);
  if(!db||!secret) return json({error:'ingest_disabled'},503);
  if(!await authorized(request.headers.get('Authorization'),secret)) return json({error:'unauthorized'},401);
  if(request.headers.get('Content-Type')?.split(';')[0]?.trim()!=='application/json') return json({error:'invalid_content_type'},415);
  let handle:string,avatarUrl:string;
  try {
    const input=await readBody(request,1024);
    if(!input||Object.keys(input).length!==2||typeof input.handle!=='string'||typeof input.avatarUrl!=='string'||
      !handlePattern.test(input.handle)||!sourcePattern.test(input.avatarUrl)) throw new TypeError();
    ({handle,avatarUrl}=input);
  } catch (error) {return json({error:'invalid_avatar'},error instanceof RangeError?413:400);}
  try {
    const row=await db.prepare('SELECT avatar_source FROM kol_account WHERE handle=?').bind(handle).first<{avatar_source:string|null}>();
    if(!row) return json({error:'unknown_account'},404);
    if(row.avatar_source===avatarUrl) return json({updated:false});
    let avatar:Awaited<ReturnType<typeof fetchImage>>;
    try {avatar=await fetchImage(avatarUrl,fetcher);}
    catch {return json({error:'avatar_unavailable'},422);}
    const result=await db.prepare('UPDATE kol_account SET avatar_source=?,avatar_type=?,avatar_version=?,avatar_blob=? WHERE handle=? AND avatar_source IS ?')
      .bind(avatarUrl,avatar.type,avatar.version,avatar.image.buffer,handle,row.avatar_source).run();
    if(!result.meta.changes) return json({error:'profile_changed'},409);
    return json({updated:true});
  } catch {return json({error:'store_unavailable'},503);}
}

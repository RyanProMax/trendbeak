import {open} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';

const [handle,avatarUrl,...extra]=process.argv.slice(2);
if(!handle||!avatarUrl||extra.length||!/^[a-z0-9_]{1,15}$/.test(handle)||
  !/^https:\/\/pbs\.twimg\.com\/profile_images\/\d{5,25}\/[A-Za-z0-9_-]{1,100}\.(?:jpg|jpeg|png|webp)$/.test(avatarUrl)) {
  throw new Error('Usage: node scripts/kol-avatar-sync.mjs <X handle without @> <verified X profile image URL>');
}
let token=process.env.KOL_AVATAR_TOKEN;
if(!token) {
  const file=await open(join(homedir(),'.config','trendbeak','kol-avatar-token'),'r')
    .catch(()=>{throw new Error('Trendbeak avatar credential unavailable');});
  try {
    const {size,mode}=await file.stat();
    if(size>129||(mode&0o077)) throw new Error('Invalid Trendbeak avatar credential file');
    token=(await file.readFile('utf8')).trim();
  } finally {await file.close();}
}
if(!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('Invalid Trendbeak avatar credential');
const res=await fetch('https://trendbeak.com/api/opinions/avatars',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(15_000),
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({handle,avatarUrl}),
});
if(!res.ok) throw new Error('Trendbeak avatar update failed: HTTP '+res.status);
const result=await res.json();
if(typeof result.updated!=='boolean') throw new Error('Invalid Trendbeak avatar response');
console.log(JSON.stringify({handle,updated:result.updated}));

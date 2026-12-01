export async function authorized(value: string | null, secret: string | undefined) {
  if (!secret || !/^[A-Za-z0-9_-]{32,128}$/.test(secret) || !/^Bearer [A-Za-z0-9_-]{32,128}$/.test(value ?? '')) return false;
  const enc = new TextEncoder();
  const [given, expected] = await Promise.all([value!.slice(7),secret].map(s=>crypto.subtle.digest('SHA-256',enc.encode(s))));
  const a=new Uint8Array(given), b=new Uint8Array(expected); let diff=0;
  for(let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff===0;
}
export async function readBody(request:Request, limit:number) {
  if(Number(request.headers.get('content-length'))>limit) throw new RangeError();
  const reader=request.body?.getReader(); if(!reader) throw new TypeError();
  let n=0, text='';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  for (;;) {
    const {done,value}=await reader.read(); if(done) break;
    n+=value.length;
    if(n>limit) { await reader.cancel(); throw new RangeError(); }
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}

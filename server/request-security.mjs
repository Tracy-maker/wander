import {isIP} from 'node:net';

// Only the managed Vercel runtime may trust the platform's overwritten
// visitor-IP header. Standalone servers ignore all forwarding headers.
export function requestAddress(request,env=process.env){
 const headers=request.headers??{};
 const address=env.VERCEL==='1'&&typeof headers['x-vercel-forwarded-for']==='string'
  ?headers['x-vercel-forwarded-for'].trim():request.socket?.remoteAddress??'';
 return typeof address==='string'&&isIP(address)?address.toLowerCase():'unknown';
}

export function parseJsonBody(request,limit){
 const type=request.headers?.['content-type'];
 if(typeof type!=='string'||!/^application\/json(?:\s*;|$)/i.test(type))throw Object.assign(Error('Send JSON.'),{status:415});
 const length=request.headers?.['content-length'];
 if(typeof length==='string'&&(!/^\d+$/.test(length)||Number(length)>limit))throw Object.assign(Error('Request too large.'),{status:413});
 const body=request.body;
 const raw=typeof body==='string'?body:Buffer.isBuffer(body)?body.toString('utf8'):JSON.stringify(body);
 if(raw===undefined)throw Object.assign(Error('Invalid JSON.'),{status:400});
 if(Buffer.byteLength(raw)>limit)throw Object.assign(Error('Request too large.'),{status:413});
 return JSON.parse(raw);
}

export function boundedQuery(query,limit=8192){
 if(query===undefined)return true;
 if(!query||typeof query!=='object'||Array.isArray(query))return false;
 const entries=Object.entries(query);
 if(entries.length>32)return false;
 let size=0;
 for(const [key,value] of entries){
  if(key.length>64||typeof value!=='string'&&value!==undefined)return false;
  size+=Buffer.byteLength(key)+Buffer.byteLength(value??'');
  if(size>limit)return false;
 }
 return true;
}

// Count decompressed streaming bytes, not merely an upstream Content-Length.
// The non-Response branch exists solely for injected test doubles.
export async function boundedProviderJson(response,maxBytes=8*1024*1024){
 if(!(response instanceof Response))return response.json();
 const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
 if(type&&type!=='application/json'&&!type.endsWith('+json')&&type!=='text/plain'){
  void response.body?.cancel().catch(()=>{});throw Error('Unexpected provider content type.');
 }
 const length=Number(response.headers.get('content-length'));
 if(length>maxBytes){void response.body?.cancel().catch(()=>{});throw Error('Provider response too large.');}
 if(!response.body)throw Error('Empty provider response.');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 const parts=[];let bytes=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>maxBytes)throw Error('Provider response too large.');
   parts.push(decoder.decode(value,{stream:true}));
  }
  parts.push(decoder.decode());
  return JSON.parse(parts.join(''));
 }catch(error){void reader.cancel().catch(()=>{});throw error;}
 finally{reader.releaseLock();}
}

// The quota ledger expects a tiny integer acknowledgement. An oversized,
// malformed or contradictory response must never authorize provider activity.
export async function boundedRedisReceipt(response,allowed){
 const value=await boundedProviderJson(response,4096);
 if(!value||typeof value!=='object'||Array.isArray(value)||value.error!=null||
    !Object.hasOwn(value,'result')||!Number.isSafeInteger(value.result)||!allowed.includes(value.result))return null;
 return value.result;
}

export function validRouteRequest(v){
 if(!v||typeof v!=='object'||!['walk','car','transit'].includes(v.mode))return false;
 if(typeof v.date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(v.date)||typeof v.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time))return false;
 const date=new Date(v.date+'T00:00:00Z'); if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==v.date)return false;
 return ['origin','destination'].every(k=>Array.isArray(v[k])&&v[k].length===2&&v[k].every(Number.isFinite)&&Math.abs(v[k][0])<=90&&Math.abs(v[k][1])<=180);
}
export const unavailable=()=>({status:'unavailable',routes:[]});
const hits=new Map();
export async function resolveRoute(body,ip,env=process.env,fetcher=fetch){
 const inTokyo=([lat,lon])=>lat>=35.55&&lat<=35.79&&lon>=139.57&&lon<=139.85;
 const inMelbourne=([lat,lon])=>lat>=-38.00&&lat<=-37.72&&lon>=144.82&&lon<=145.11;
 const ends=[body.origin,body.destination];
 const region=ends.every(inTokyo)?'tokyo':ends.every(inMelbourne)?'melbourne':null;
 if(!region)return {status:'not_covered',routes:[]};
 const url=region==='tokyo'?env.ROUTE_ESTIMATE_TOKYO_URL:env.ROUTE_ESTIMATE_MELBOURNE_URL;
 const token=env.ROUTE_ESTIMATE_TOKEN;
 if(!url||!token)return unavailable();
 const now=Date.now();
 for(const [k,t] of hits)if(t.until<now)hits.delete(k);
 if(!hits.has(ip)&&hits.size>=1000)return unavailable();
 const bucket=hits.get(ip)||{count:0,until:now+60000};hits.set(ip,bucket);
 if(++bucket.count>12)return unavailable();
 try{
  const target=new URL('/v1/check',url);
  if(target.protocol!=='https:'&&!(env.NODE_ENV!=='production'&&['127.0.0.1','localhost'].includes(target.hostname)))return unavailable();
  const {origin,destination,date,time,mode}=body;
  const res=await fetcher(target,{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(13000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({origin,destination,date,time,mode})});
  if(!res.ok||Number(res.headers.get('Content-Length'))>450000)return unavailable();
  const text=await res.text();
  if(text.length>450000)return unavailable();
  const value=JSON.parse(text);
  if(value?.status==='ok'&&Array.isArray(value.routes)&&value.routes.length<=1)return {...value,region};
  if(['not_covered','no_verified_route'].includes(value?.status))return {status:value.status,routes:[]};
  return unavailable();
 }catch{return unavailable();}
}

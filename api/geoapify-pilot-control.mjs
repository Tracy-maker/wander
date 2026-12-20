import {createHash,timingSafeEqual} from 'node:crypto';
import {runPilot} from '../scripts/run-geoapify-preview-pilot.mjs';

const host='wander-git-quality-unified-remediation-tracymakers-projects.vercel.app';
const path='/api/geoapify-pilot-control';
const day='2026-12-20';
const pins={
 8:[[51.5008255,-0.1160102],[51.4964677,-0.1114574]],
 9:[[48.8514115,2.3267964],[48.8418681,2.3297256]],
 10:[[48.8514115,2.3267964],[48.8418681,2.3297256]]
};
const hex=/^[0-9a-f]{64}$/;
export function active(env,requestHost,date){
 return requestHost===host&&date===day&&env.VERCEL_ENV==='preview'&&
   env.VERCEL_GIT_COMMIT_REF==='quality/unified-remediation'&&
   /^[0-9a-f]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA??'')&&
   env.VERCEL_GIT_COMMIT_SHA===env.GEOAPIFY_CONTROL_COMMIT&&
   env.GEOAPIFY_PREVIEW_PILOT_ENABLED==='true'&&env.GEOAPIFY_PREVIEW_ROUTING_ENABLED!=='true'&&
   env.GEOAPIFY_PILOT_RECONCILED!=='true';
}
export function permit(env,body){
 if(!body||Object.keys(body).length!==5||![8,9,10].includes(body.step)||
   body.total!==body.step||body.routing!==body.step-1||body.geocoding!==1||
   typeof body.token!=='string'||!hex.test(body.token))return null;
 const expected=env['GEOAPIFY_CONTROL_HASH_'+body.step];
 if(typeof expected!=='string'||!hex.test(expected))return null;
 const digest=createHash('sha256').update(body.token).digest();
 if(!timingSafeEqual(digest,Buffer.from(expected,'hex')))return null;
 return {...env,GEOAPIFY_PILOT_BUILD_SHA:env.VERCEL_GIT_COMMIT_SHA,
   GEOAPIFY_PILOT_UTC_DATE:day,GEOAPIFY_PILOT_STEP:String(body.step),
   GEOAPIFY_PILOT_OBSERVED_CREDITS:String(body.total),
   GEOAPIFY_PILOT_PUBLIC_PINS:JSON.stringify(pins[body.step])};
}

const script=`
const f=document.querySelector('form'), msg=document.querySelector('output');
f.addEventListener('submit',async e=>{
 e.preventDefault();const submit=f.querySelector('button');submit.disabled=true;
 try {
  const file=f.querySelector('input[type=file]').files[0];
  if(!file||file.size>512)throw Error('Permit file required');
  const local=JSON.parse(await file.text());
  const step=Number(f.elements.step.value), total=Number(f.elements.total.value),
    routing=Number(f.elements.routing.value),geocoding=Number(f.elements.geocoding.value);
  const result=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({step,total,routing,geocoding,token:local[String(step)]})});
  msg.textContent=JSON.stringify(await result.json());
 } catch {msg.textContent='No receipt. Check the deployment logs before any further action.';}
 finally {f.querySelector('input[type=file]').value='';}
});
`;
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Preview route pilot</title><h1>Preview route pilot</h1><p>Enter independently verified UTC dashboard totals. This page never retries.</p>
<form><label>Step <select name="step"><option>8</option><option>9</option><option>10</option></select></label>
<label>Total credits <input name="total" type="number" required></label>
<label>Routing credits <input name="routing" type="number" required></label>
<label>Geocoding credits <input name="geocoding" type="number" required></label>
<label>Local permit file <input type="file" accept="application/json" required></label>
<button type="submit">Run one isolated route</button></form><output aria-live="polite"></output><script>${script}</script></html>`;
const scriptHash=createHash('sha256').update(script).digest('base64');
export function handlerFor(env=process.env,runner=runPilot,clock=()=>new Date()){
 return async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!active(env,req.headers.host,clock().toISOString().slice(0,10)))return res.status(404).json({status:'not-found'});
  if(req.method==='GET'){
   res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'sha256-${scriptHash}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.status(200).send(html);
  }
  if(req.method!=='POST'||req.headers.origin!=='https://'+host||req.url?.split('?')[0]!==path||
    !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')||
    Number(req.headers['content-length']??0)>512)return res.status(403).json({status:'denied'});
  let body=req.body;
  try{if(typeof body==='string'){if(body.length>512)throw Error();body=JSON.parse(body);}}
  catch{return res.status(403).json({status:'denied'});}
  const authorized=permit(env,body);
  if(!authorized)return res.status(403).json({status:'denied'});
  let receipt;
  await runner(authorized,fetch,line=>{console.info(line);if(line.startsWith('WANDER_GEO_PILOT {'))receipt=JSON.parse(line.slice(17));});
  return res.status(receipt?200:409).json(receipt??{status:'no-receipt'});
 };
}
export default handlerFor();

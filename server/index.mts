import type {IncomingMessage, ServerResponse} from 'node:http';
import {createServer} from 'node:http';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runTravelAgent,validateRequest} from './travel-agent.mjs';
import {pipFreeCompletion} from './pip-free-failover.mjs';
import {localRoutes} from './api-handlers/local-routes.mts';
import {resolveRoute, validRouteRequest, unavailable, routeCoverage} from './route-estimate.mjs';
import type {PublicRequest, PublicResponse} from './public-api.mjs';

function localApiRequest(req: IncomingMessage): PublicRequest {
 // The standalone server is not behind Vercel's verified proxy headers.
 const headers = {...req.headers};
 delete headers['x-vercel-forwarded-for'];
 delete headers['x-forwarded-for'];
 return {method: req.method, query: Object.fromEntries(new URL(req.url!, 'http://localhost').searchParams),
  headers, socket: req.socket};
}
function localApiResponse(res: ServerResponse): PublicResponse {
 return {
  setHeader: (name, value) => res.setHeader(name, value),
  status: code => ({json: value => {
   res.statusCode = code;
   res.setHeader('Content-Type', 'application/json');
   res.end(JSON.stringify(value));
  }}),
 };
}
const root=resolve(fileURLToPath(new URL('../build/',import.meta.url)));
const port=Number(process.env.PORT||8787),host=process.env.HOST||'127.0.0.1';
type HttpError = {status?: number; message?: string};
const types: Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.json':'application/json','.ico':'image/x-icon','.woff2':'font/woff2','.webp':'image/webp'};
const hits=new Map<string,{count:number;until:number}>();
const respond=(res: ServerResponse,status: number,obj: unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));};
async function readBody(req: IncomingMessage): Promise<unknown>{let size=0,parts: Buffer[]=[];for await(const part of req){size+=part.length;if(size>8192)throw Object.assign(Error('Request too large.'),{status:413});parts.push(part);}try{return JSON.parse(Buffer.concat(parts).toString());}catch{throw Object.assign(Error('Invalid JSON.'),{status:400});}}
const server=createServer(async(req,res)=>{
 let path;try{path=decodeURIComponent(new URL(req.url!,'http://localhost').pathname);}catch{return respond(res,400,{message:'Invalid URL.'});}
 const localRoute = localRoutes.get(path);
 if(localRoute)return localRoute(localApiRequest(req), localApiResponse(res));
 if(path==='/api/route-estimate'){
  if(req.method==='GET')return respond(res,200,routeCoverage());
  if(req.method!=='POST')return respond(res,405,unavailable());
  try{
   const origin=req.headers.origin;
   if(origin&&new URL(origin).host!==req.headers.host)return respond(res,403,unavailable());
   const body=await readBody(req);
   if(!validRouteRequest(body))return respond(res,400,unavailable());
   return respond(res,200,await resolveRoute(body,req.socket.remoteAddress||'local'));
  }catch(error){return respond(res,(error as HttpError).status||400,unavailable());}
 }
 if(path==='/api/travel-agent'){
  if(req.method!=='POST')return respond(res,405,{message:'POST required.'});
  if(process.env.AGENT_ENABLED!=='true')return respond(res,503,{message:'Optional AI service disabled. Offline travel tips are available.'});
  const origin=req.headers.origin;
  if(origin){try{if(new URL(origin).host!==req.headers.host&&origin!==process.env.ALLOWED_ORIGIN)return respond(res,403,{message:'Origin not allowed.'});}catch{return respond(res,403,{message:'Origin not allowed.'});}}
  const now=Date.now();for(const [ip,hit] of hits)if(hit.until<=now)hits.delete(ip);
  const ip=req.socket.remoteAddress||'local';if(!hits.has(ip)&&hits.size>=1000)return respond(res,429,{message:'Service busy.'});
  const hit=hits.get(ip)||{count:0,until:now+60000};hits.set(ip,hit);if(++hit.count>5)return respond(res,429,{message:'Too many requests. Try again in a minute.'});
  try{const body=await readBody(req);validateRequest(body);return respond(res,200,await runTravelAgent(body,{complete:(messages,tools,signal,intent,acceptDraft)=>pipFreeCompletion(messages,tools,signal,{intent,acceptDraft}),signal:AbortSignal.timeout(45000)}));}catch(error){const e=error as HttpError;return respond(res,e.status||502,{message:e.status?e.message:'Travel assistant could not complete the request. Try again.'});}
 }
 if(path.startsWith('/api/'))return respond(res,404,{message:'Unknown API route.'});
 if(!['GET','HEAD'].includes(req.method!))return respond(res,405,{message:'Method not allowed.'});
 const candidate=resolve(root,'.'+path);
 if(candidate!==root&&!candidate.startsWith(root+sep))return respond(res,403,{message:'Invalid path.'});
 const file=existsSync(candidate)&&statSync(candidate).isFile()?candidate:resolve(root,'index.html');
 if(!existsSync(file))return respond(res,503,{message:'Build the frontend with npm run build first.'});
 res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
 if(req.method==='HEAD')return res.end();createReadStream(file).pipe(res);
});
server.requestTimeout=15000;server.headersTimeout=10000;server.listen(port,host,()=>console.log('WanderWhiz listening on http://'+host+':'+port));

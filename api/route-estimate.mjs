import {parseJsonBody,requestAddress} from '../server/request-security.mjs';
import {getVercelOidcToken} from '@vercel/oidc';
import {resolveRoute,validRouteRequest,unavailable,routeCoverage} from '../server/route-estimate.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method==='GET')return res.status(200).json(routeCoverage());
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json(unavailable());}
 const origin=req.headers.origin;
 try{if(origin&&new URL(origin).host!==req.headers.host)return res.status(403).json(unavailable());}catch{return res.status(403).json(unavailable());}
 let body;
 try{body=parseJsonBody(req,2048);}catch(error){return res.status(error.status||400).json(unavailable());}
 if(!validRouteRequest(body))return res.status(400).json(unavailable());
 const ip=requestAddress(req);
 return res.status(200).json(await resolveRoute(body,ip,process.env,fetch,getVercelOidcToken));
}

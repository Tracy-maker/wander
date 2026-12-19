import {getVercelOidcToken} from '@vercel/oidc';
import {resolveRoute,validRouteRequest,unavailable,routeCoverage} from '../server/route-estimate.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method==='GET')return res.status(200).json(routeCoverage());
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json(unavailable());}
 const origin=req.headers.origin;
 try{if(origin&&new URL(origin).host!==req.headers.host)return res.status(403).json(unavailable());}catch{return res.status(403).json(unavailable());}
 let body=req.body;
 try{if(typeof body==='string'){if(body.length>2048)return res.status(413).json(unavailable());body=JSON.parse(body);}}catch{return res.status(400).json(unavailable());}
 if(!validRouteRequest(body))return res.status(400).json(unavailable());
 const maybeIp=req.headers['x-vercel-forwarded-for'];
 const ip=typeof maybeIp==='string'?maybeIp.split(',')[0].trim():req.socket?.remoteAddress??'unknown';
 return res.status(200).json(await resolveRoute(body,ip,process.env,fetch,getVercelOidcToken));
}

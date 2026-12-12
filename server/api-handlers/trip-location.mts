import type {ApiRequest,ApiResponse} from '../agent-http.mjs';
import {tripLocation} from '../tripLocation.mjs';
import {limited} from '../discovery.mjs';
export default async function handler(req: ApiRequest,res: ApiResponse){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).json({message:'GET required.'});
 const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
 if(limited(ip,'trip-location'))return res.status(429).json({message:'Too many requests.'});
 try{return res.status(200).json(await tripLocation(req.query,req.headers));}catch{return res.status(503).json({message:'Location lookup unavailable.'});}
}

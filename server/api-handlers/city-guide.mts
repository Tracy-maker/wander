import type {ApiRequest,ApiResponse} from '../agent-http.mjs';
import {cityGuide} from '../cityGuide.mjs';
import {limited} from '../discovery.mjs';
export default async function handler(req: ApiRequest,res: ApiResponse){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({message:'GET required.'});
 const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
 if(limited(ip,'city-guide'))return res.status(429).json({message:'Too many requests. Try again shortly.'});
 try{return res.status(200).json(await cityGuide(req.query||{}));}catch(error){const e=error as {status?: number; message?: string};return res.status(e.status||503).json({message:'City guide unavailable. Try again shortly.'});}
}

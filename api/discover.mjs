import {discoverPlaces,limited} from '../server/discovery.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({message:'GET required.'});
 const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
 if(limited(ip,'discover'))return res.status(429).json({message:'Too many requests. Try again shortly.'});
 try{return res.status(200).json(await discoverPlaces(req.query||{}));}catch(e){return res.status(e.status||503).json({message:e.status?e.message:'Provider unavailable.'});}
}

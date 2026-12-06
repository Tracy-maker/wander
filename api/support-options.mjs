import {supportOptions} from '../server/supportOptions.mjs';
export default function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({message:'Method not allowed.'});}
 const country=process.env.VERCEL==='1'?req.headers['x-vercel-ip-country']:null;
 return res.status(200).json(supportOptions(country,process.env.SUPPORT_CHECKOUTS));
}

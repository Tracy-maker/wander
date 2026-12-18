'use strict';
// Node preload for a repeatable local browser/API smoke against the dated
// DATAtourisme and NYC data, using an independent reviewed NYC civil date.
// Browser network is separately restricted by Playwright.
const OriginalDate=Date;
const now=new OriginalDate(process.env.TEST_NYC_SNAPSHOT_CLOCK==='true'
 ?require('./reviewed-nyc-case.cjs').clock:'2026-12-18T09:00:00Z').valueOf();
global.Date=class extends OriginalDate{
 constructor(...args){super(...(args.length?args:[now]));}
 static now(){return now;}
};
const originalFetch=global.fetch;
global.fetch=(input,options)=>{
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Dated browser fixture blocks upstream traffic');
 return originalFetch(input,options);
};

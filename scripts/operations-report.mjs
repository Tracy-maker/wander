import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const outcomes=new Set(['ok','draft_incomplete','timeout','rate_limited','local_rate_limited','unavailable','unverified','failed']);
const services=new Set(['Pip','Explore','Events','City guide','Location','Health']);
const bounds=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const pct=(values,percent)=>values.length?values[Math.max(0,Math.ceil(percent*values.length)-1)]:null;
export function summarizeOperations(input){
 const buckets=new Map();
 let skipped=0;
 for(const item of input){
  if(!item||typeof item!=='object'||!services.has(item.service)||!outcomes.has(item.outcome)||!bounds(item.elapsedMs,0,300000)){skipped++;continue;}
  const b=buckets.get(item.service)??{times:[],outcomes:Object.create(null),usage:{input:0,output:0,total:0},coverage:{input:0,output:0,total:0},attempts:0};
  b.times.push(Math.round(item.elapsedMs));b.outcomes[item.outcome]=(b.outcomes[item.outcome]??0)+1;
  if(item.service==='Pip'&&Number.isInteger(item.completedProviderAttempts)&&bounds(item.completedProviderAttempts,0,100)){
   b.attempts+=item.completedProviderAttempts;
   for(const name of ['input','output','total']){
    const row=item.observedTokens?.[name];
    if(!Number.isSafeInteger(row?.count)||!bounds(row.count,0,1000000000)||!Number.isInteger(row.attemptsReporting)||!bounds(row.attemptsReporting,1,item.completedProviderAttempts))continue;
    b.usage[name]+=row.count;b.coverage[name]+=row.attemptsReporting;
   }
  }
  buckets.set(item.service,b);
 }
 return {mode:'operator-supplied samples only',accepted:input.length-skipped,ignored:skipped,services:[...buckets].map(([service,b])=>{
  b.times.sort((a,c)=>a-c);
  return {service,samples:b.times.length,outcomes:b.outcomes,p50Ms:pct(b.times,.5),p95Ms:pct(b.times,.95),
   ...(service==='Pip'?{completedProviderAttempts:b.attempts,tokens:Object.fromEntries(Object.keys(b.usage).map(name=>[name,{count:b.coverage[name]?b.usage[name]:null,attemptsReporting:b.coverage[name]}]))}:{})};
 })};
}
export function fromJsonLines(input){
 if(typeof input!=='string'||Buffer.byteLength(input)>5000000)throw Error('Provide at most 5 MB of normalized measurements.');
 return input.split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line);}catch{return null;}});
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{
  if(!process.argv[2])throw Error('Usage: node scripts/operations-report.mjs normalized-samples.jsonl');
  const source=await readFile(process.argv[2],'utf8');
  console.log(JSON.stringify(summarizeOperations(fromJsonLines(source)),null,2));
 }catch(error){console.error(error instanceof Error?error.message:'Could not read the samples.');process.exitCode=1;}
}

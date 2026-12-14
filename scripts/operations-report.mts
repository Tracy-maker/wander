import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const outcomes=new Set(['ok','draft_incomplete','timeout','rate_limited','local_rate_limited','unavailable','unverified','failed']);
const services=new Set(['Pip','Explore','Food','Events','City guide','Location','Health']);
const tokenNames=['input','output','total'] as const;
type TokenName=typeof tokenNames[number];
type TokenCounts=Record<TokenName,number>;
type TokenSummary=Record<TokenName,{count:number|null;attemptsReporting:number}>;
type Bucket={times:number[];outcomes:Record<string,number>;usage:TokenCounts;coverage:TokenCounts;attempts:number};
const isRecord=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const bounds=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const pct=(values:number[],percent:number)=>values.length?values[Math.max(0,Math.ceil(percent*values.length)-1)]:null;

export function summarizeOperations(input:readonly unknown[]){
 const buckets=new Map<string,Bucket>();
 let skipped=0;
 for(const item of input){
  if(!isRecord(item)||typeof item.service!=='string'||!services.has(item.service)||typeof item.outcome!=='string'||!outcomes.has(item.outcome)||!bounds(item.elapsedMs,0,300000)){skipped++;continue;}
  const b:Bucket=buckets.get(item.service)??{times:[],outcomes:Object.create(null),usage:{input:0,output:0,total:0},coverage:{input:0,output:0,total:0},attempts:0};
  b.times.push(Math.round(item.elapsedMs));b.outcomes[item.outcome]=(b.outcomes[item.outcome]??0)+1;
  const attempts=item.completedProviderAttempts;
  if(item.service==='Pip'&&bounds(attempts,0,100)&&Number.isInteger(attempts)){
   b.attempts+=attempts;
   const tokens=isRecord(item.observedTokens)?item.observedTokens:null;
   for(const name of tokenNames){
    const row=tokens?.[name];
    if(!isRecord(row)||!bounds(row.count,0,1000000000)||!Number.isSafeInteger(row.count)||!bounds(row.attemptsReporting,1,attempts)||!Number.isInteger(row.attemptsReporting))continue;
    b.usage[name]+=row.count;b.coverage[name]+=row.attemptsReporting;
   }
  }
  buckets.set(item.service,b);
 }
 return {mode:'operator-supplied samples only',accepted:input.length-skipped,ignored:skipped,services:[...buckets].map(([service,b])=>{
  b.times.sort((a,c)=>a-c);
  const tokensFor=(name:TokenName)=>({count:b.coverage[name]?b.usage[name]:null,attemptsReporting:b.coverage[name]});
  const tokens:TokenSummary={input:tokensFor('input'),output:tokensFor('output'),total:tokensFor('total')};
  return {service,samples:b.times.length,outcomes:b.outcomes,p50Ms:pct(b.times,.5),p95Ms:pct(b.times,.95),
   ...(service==='Pip'?{completedProviderAttempts:b.attempts,tokens}:{})};
 })};
}

export function fromJsonLines(input:unknown):unknown[]{
 if(typeof input!=='string'||Buffer.byteLength(input)>5000000)throw Error('Provide at most 5 MB of normalized measurements.');
 return input.split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line) as unknown;}catch{return null;}});
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{
  if(!process.argv[2])throw Error('Usage: node scripts/operations-report.mts normalized-samples.jsonl');
  const source=await readFile(process.argv[2],'utf8');
  console.log(JSON.stringify(summarizeOperations(fromJsonLines(source)),null,2));
 }catch(error){console.error(error instanceof Error?error.message:'Could not read the samples.');process.exitCode=1;}
}

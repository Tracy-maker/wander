import {isPipTripCreationRequest} from './pipItinerary.mjs';
import type {ItineraryDraft} from './pipItinerary.mjs';
import {currencyDecimals,LOCAL_CURRENCIES} from './tripCurrency.ts';

export type PlanningTurn={role:'user'|'assistant';content:string};
export type PipBudgetMode='money-saver'|'balanced'|'comfort';
export type PipPlanningChoices={days?:number;budget?:{amount:number;currency:string};mode?:PipBudgetMode};

const clarification=(q:string)=>/[?？]/u.test(q)&&(/\b(?:destination|city|days|duration|budget|currency|interests|preferences|dates|how long|where (?:would|do|are|will) you|how much (?:would|do|can) you|what (?:would|do) you (?:like|want))\b/iu.test(q)||/目的地|城市|几天|多久|预算|币种|兴趣|哪天|想去哪里|想做什么/iu.test(q));
const preferenceReply=(q:string)=>q.length<=160&&!/\?|？|^(?:what|which|when|where|who|why|how|can|could|is|are|do|does|will|tell me|explain|describe|cancel|stop|forget|never mind|no thanks)\b|(?:取消|不用了|算了|不规划)/iu.test(q);
/** Continue an explicit new-trip request only while the previous assistant is
 * asking for missing planning details. Ordinary city, weather and Q&A turns
 * do not inherit permission to generate a trip draft. */
export function pipPlanContinuation(question:string,prior:PlanningTurn[]){
 if(isPipTripCreationRequest(question)||!preferenceReply(question))return null;
 const last=prior.at(-1);
 if(last?.role!=='assistant'||!clarification(last.content))return null;
 for(let index=prior.length-2;index>=0;index--){
  const turn=prior[index];
  if(turn.role==='user'&&isPipTripCreationRequest(turn.content))return prior.slice(index);
 }
 return null;
}

// Keep the original explicit plan request, as well as the latest answers to
// clarification questions, inside the existing six-turn / 500-character cap.
export function boundedPipPlanHistory(prior:PlanningTurn[]){
 if(prior.length<=6)return prior;
 const start=prior[0],last=prior.at(-1)!;
 const answers=prior.slice(1,-1).filter(turn=>turn.role==='user').slice(-4);
 return [start,...answers,last];
}

const codeSet=new Set(LOCAL_CURRENCIES);
const currencyNames:Record<string,string>={澳元:'AUD',澳币:'AUD',日元:'JPY',日币:'JPY',人民币:'CNY',美元:'USD',欧元:'EUR',港币:'HKD',英镑:'GBP',新加坡元:'SGD',韩元:'KRW'};
const currencyPattern='(?:[A-Za-z]{3}|澳元|澳币|日元|日币|人民币|美元|欧元|港币|英镑|新加坡元|韩元)';
const amountPattern='(?:\\d{1,3}(?:,\\d{3})+|\\d{1,10})(?:\\.\\d{1,4})?';
const isoBefore=new RegExp('(?<![A-Za-z0-9])('+currencyPattern+')\\s*[$¥€£]?\\s*('+amountPattern+')(?![\\d]|[.,]\\d)','gu');
const isoAfter=new RegExp('(?<![\\d.,-])('+amountPattern+')\\s*('+currencyPattern+')(?![A-Za-z])','gu');

function statedBudget(text:string):PipPlanningChoices['budget']|null|undefined{
 const matches:{amount:number;currency:string;index:number;budgetLabel:boolean}[]=[];
 const add=(currencyText:string,amountText:string,index:number)=>{
  const currency=currencyNames[currencyText]||currencyText.toUpperCase();
  if(!codeSet.has(currency))return;
  const amount=Number(amountText.replace(/,/g,''));
  const precision=currencyDecimals(currency);
  const minor=Math.round(amount*10**precision);
  if(!Number.isFinite(amount)||amount<=0||!Number.isSafeInteger(minor)||minor>999999999999||
    (amountText.split('.')[1]?.length??0)>precision)return;
  const prefix=text.slice(Math.max(0,index-32),index);
  matches.push({amount,currency,index,budgetLabel:/\b(?:total(?: trip)? budget|budget|spending limit|total to spend)\s*(?:is|of|around|about|[:=])?\s*$/iu.test(prefix)||/(?:预算|总预算|一共花|总花费)\s*(?:是|为|[:：])?\s*$/u.test(prefix)});
 };
 for(const m of text.matchAll(isoBefore))add(m[1],m[2],m.index);
 for(const m of text.matchAll(isoAfter))add(m[2],m[1],m.index);
 if(!matches.length)return undefined;
 const distinct=(rows:typeof matches)=>[...new Map(rows.map(({amount,currency})=>[currency+':'+amount,{amount,currency}])).values()];
 const labelled=distinct(matches.filter(value=>value.budgetLabel));
 const all=labelled.length?labelled:distinct(matches);
 // Multiple unrelated amounts are not a confirmed total.
 return all.length===1?all[0]:null;
}
function statedMode(text:string):PipBudgetMode|undefined{
 const q=text.toLowerCase();
 if(/\b(?:not|no)\s+(?:a\s+)?money[- ]sav(?:er|ing)\b|不(?:用|要)省钱模式/u.test(q))return undefined;
 if(/\bmoney[- ]sav(?:er|ing)\b|省钱模式|节省模式/u.test(q))return 'money-saver';
 if(/^\s*balanced\s*$/i.test(q)||/\b(?:balanced\s+(?:budget|spending)|(?:budget|spending)\s+(?:mode|style)\s*[:=]?\s*balanced)\b|均衡模式/u.test(q))return 'balanced';
 if(/^\s*comfort\s*$/i.test(q)||/\b(?:comfort\s+(?:budget|spending)|(?:budget|spending)\s+(?:mode|style)\s*[:=]?\s*comfort)\b|舒适模式/u.test(q))return 'comfort';
 return undefined;
}
export function pipPlanningChoices(question:string,activePlan:PlanningTurn[]|null=null):PipPlanningChoices{
 const userText=[...(activePlan??[]).filter(turn=>turn.role==='user').map(turn=>turn.content),question].reverse();
 let days:number|undefined,budget:PipPlanningChoices['budget'],mode:PipBudgetMode|undefined,budgetSeen=false;
 for(const text of userText){
  const duration=text.match(/\b(\d{1,3})(?:[ -](?:day|days))\b|(?<!\d)(\d{1,3})\s*天/u);
  if(days===undefined&&duration){const n=Number(duration[1]||duration[2]);if(n>=1&&n<=180)days=n;}
  if(!budgetSeen){const found=statedBudget(text);if(found!==undefined){budgetSeen=true;budget=found??undefined;}}
  if(!mode)mode=statedMode(text);
 }
 return {...(days?{days}:{}),...(budget?{budget}:{}),...(mode?{mode}:{})};
}

/** Only the traveler's explicit original currency/amount is authoritative.
 * Model currency conversion is never used. If the model answered in another
 * currency, its stop estimates have unknown units and must be discarded. */
export function applyExplicitPipChoices(plan:ItineraryDraft,choices:PipPlanningChoices){
 const amount=choices.budget?.amount,currency=choices.budget?.currency;
 const changedCurrency=Boolean(currency&&currency!==plan.currency);
 return {...plan,
  ...(amount!==undefined&&currency?{budget:amount,currency}:{}),
  ...(changedCurrency?{days:plan.days.map(day=>({...day,items:day.items.map(item=>({...item,estimate:null}))}))}:{}),
  ...(choices.mode?{budgetAllocation:{mode:choices.mode}}:{}),
 };
}

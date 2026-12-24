import {datedModelEvent,unsupportedModelGuarantee,neutralModelTitle} from './pipModelClaims.ts';
import {isPipTripCreationRequest,validDate,MAX_TRIP_DAYS} from './pipItinerary.mjs';
import {MAX_TRAVELERS} from './tripParty.ts';
import type {ItineraryDraft} from './pipItinerary.mjs';
import {currencyDecimals,LOCAL_CURRENCIES} from './tripCurrency.ts';
import {budgetScopeFromText,validateBudgetScope,type BudgetScope} from './budgetScope.ts';

export type PlanningTurn={role:'user'|'assistant';content:string};
export type PipBudgetMode='money-saver'|'balanced'|'comfort';
export type PipPlanningChoices={days?:number;budget?:{amount:number;currency:string};mode?:PipBudgetMode;startDate?:string;travelerCount?:number;needsDateClarification?:true;needsPartyClarification?:true;needsBudgetClarification?:true;needsReserveClarification?:true;scope?:BudgetScope};

const clarification=(q:string)=>/[?？]/u.test(q)&&(/\b(?:destination|city|days|duration|budget|currency|interests|preferences|dates|start date|travell?ers|people|adults|children|party size|how many|how long|where (?:would|do|are|will) you|how much (?:would|do|can) you|what (?:would|do) you (?:like|want))\b/iu.test(q)||/目的地|城市|几天|多久|预算|币种|兴趣|哪天|人数|几个人|儿童|想去哪里|想做什么/iu.test(q));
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

const scopedBudget=Symbol('daily or per-person budget');
function statedBudget(text:string,previousQuestion:string):PipPlanningChoices['budget']|null|typeof scopedBudget|undefined{
 const matches:{amount:number;currency:string;index:number;budgetLabel:boolean;scoped:boolean}[]=[];
 const add=(currencyText:string,amountText:string,index:number,length:number)=>{
  const currency=currencyNames[currencyText]||currencyText.toUpperCase();
  if(!codeSet.has(currency))return;
  const amount=Number(amountText.replace(/,/g,''));
  const precision=currencyDecimals(currency);
  const minor=Math.round(amount*10**precision);
  if(!Number.isFinite(amount)||amount<=0||!Number.isSafeInteger(minor)||minor>999999999999||
    (amountText.split('.')[1]?.length??0)>precision)return;
  const prefix=text.slice(Math.max(0,index-48),index).split(/[;，,]/u).at(-1)??'';
  if(/(?:emergency reserve|reserve|应急备用金)\s*(?:of|is|[:：=])?\s*$/iu.test(prefix))return;
  const suffix=text.slice(index+length,index+length+40);
  const explicitTotal=/\b(?:total|whole[- ]trip|whole[- ]group|all travelers|all travellers)\b|总预算|总花费|所有旅客/iu.test(prefix);
  const priorScope=!explicitTotal&&/\b(?:daily budget|daily spending|per[- ]day|per[- ]person|per traveler|per traveller|per adult|per child)\b|每日|每天|每人/iu.test(previousQuestion);
  const scoped=priorScope||/\b(?:daily budget|daily spending|per[- ]day|per[- ]person|each day|each traveler|each traveller|per traveler|per traveller|per adult|per child)\b|每日|每天|每人/u.test(prefix.toLowerCase())||
   /^\s*(?:\/\s*(?:day|person|travell?er)|per\s+(?:day|person|travell?er|adult|child)|(?:a|each)\s+day|每(?:天|日|人))/iu.test(suffix);
  matches.push({amount,currency,index,scoped,budgetLabel:/\b(?:total(?: trip)? budget|budget|spending limit|total to spend)\s*(?:is|of|around|about|[:=])?\s*$/iu.test(prefix)||/(?:预算|总预算|一共花|总花费)\s*(?:是|为|[:：])?\s*$/u.test(prefix)});
 };
 for(const m of text.matchAll(isoBefore))add(m[1],m[2],m.index,m[0].length);
 for(const m of text.matchAll(isoAfter))add(m[2],m[1],m.index,m[0].length);
 if(!matches.length)return undefined;
 const distinct=(rows:typeof matches)=>[...new Map(rows.map(({amount,currency})=>[currency+':'+amount,{amount,currency}])).values()];
 const totals=matches.filter(value=>!value.scoped);
 if(!totals.length)return scopedBudget;
 const labelled=distinct(totals.filter(value=>value.budgetLabel));
 const all=labelled.length?labelled:distinct(totals);
 // Multiple unrelated amounts are not a confirmed total.
 return all.length===1?all[0]:null;
}
function statedMode(text:string):PipBudgetMode|undefined{
 const q=text.toLowerCase();
 if(/\b(?:not|no)\s+(?:a\s+)?(?:money[- ]sav(?:er|ing)|economy|balanced|comfort(?:able)?)\b|不(?:用|要)(?:省钱模式|经济型|舒适型|均衡模式)/u.test(q))return undefined;
 if(/\bmoney[- ]sav(?:er|ing)\b|\beconomy\s+(?:mode|style|budget|travel)\b|(?:^|[,;])\s*economy\s*(?:[,;.!]|$)|省钱模式|节省模式|经济型/u.test(q))return 'money-saver';
 if(/(?:^|[,;])\s*balanced\s*(?:[,;.!]|$)/i.test(q)||/\b(?:balanced\s+(?:budget|spending)|(?:budget|spending)\s+(?:mode|style)\s*[:=]?\s*balanced)\b|均衡模式/u.test(q))return 'balanced';
 if(/(?:^|[,;])\s*comfort(?:able)?\s*(?:[,;.!]|$)/i.test(q)||/\b(?:comfort(?:able)?\s+(?:budget|spending|mode|style|travel)|(?:budget|spending)\s+(?:mode|style)\s*[:=]?\s*comfort(?:able)?)\b|舒适模式|舒适型/u.test(q))return 'comfort';
 return undefined;
}
// Explicit calendar dates only. Relative dates and ambiguous numeric formats
// are left to the review form, never guessed from the server's clock.
function dateChoices(text:string,previousQuestion:string){
 const range=text.match(/(?:\bfrom\s+|从\s*|(?:trip dates?|日期)\s*[:：]?\s*|^\s*)(\d{4}-\d{2}-\d{2})\s*(?:to|through|until|至|到|–|—)\s*(\d{4}-\d{2}-\d{2})(?!\d)/iu);
 if(range){
  const [first,last]=range.slice(1);
  const days=validDate(first)&&validDate(last)?(Date.parse(last)-Date.parse(first))/86400000+1:0;
  return days>=1&&days<=MAX_TRIP_DAYS?{startDate:first,days}:{needsDateClarification:true as const};
 }
 const explicit=text.match(/(?:\b(?:starting|start(?: date)?|from|begin(?:ning)?)(?:\s+(?:on|is))?\s*[:=]?\s*|(?:开始(?:日期)?|起始日期|从)\s*[:：为]?\s*)(\d{4}-\d{2}-\d{2})(?!\d)/iu);
 const answer=/^\s*(\d{4}-\d{2}-\d{2})\s*[.!。]?\s*$/u.exec(text);
 const confirmed=explicit?.[1]??(/\b(?:start|begin)\b|开始日期/iu.test(previousQuestion)?answer?.[1]:undefined);
 return confirmed?validDate(confirmed)?{startDate:confirmed}:{needsDateClarification:true as const}:undefined;
}
function partyChoice(text:string,previousQuestion:string):number|null|undefined{
 // A total must be explicit. For a simple adults-and-children enumeration,
 // sum both counts; do not mistake the adults alone for the entire party.
 if(/\b\d{1,2}\s*(?:or|to|–|-)\s*\d{1,2}\s*(?:travell?ers?|people|persons?|guests?|adults?)\b|\d{1,2}\s*(?:到|至|或|-)\s*\d{1,2}\s*(?:人|位)/iu.test(text))return null;
 const total=text.match(/(?<!\d)(\d{1,3})\s*(?:(?:travell?ers?|people|persons?|guests?)\b|人|位)/iu);
 const adult=text.match(/(?<!\d)(\d{1,3})\s*(?:adults?\b|成人)/iu),child=text.match(/(?<!\d)(\d{1,3})\s*(?:child(?:ren)?\b|kids?\b|儿童)/iu);
 const answer=/^\s*(\d{1,3})\s*[.!。]?\s*$/u.exec(text);
 let count=total?Number(total[1]):undefined;
 if(adult&&child&&!/\b(?:infants?|senior|elderly)\b/iu.test(text)){
  const group=Number(adult[1])+Number(child[1]);
  if(count!==undefined&&count!==group)return null;
  count=group;
 }else if(adult&&count===undefined&&!/\b(?:child|children|kids?|infants?|senior|elderly)\b/iu.test(text))count=Number(adult[1]);
 if(count===undefined&&answer&&/\b(?:travell?ers?|people|party size|how many (?:are|of you))\b|人数|几个人/iu.test(previousQuestion))count=Number(answer[1]);
 return count===undefined?undefined:count>=1&&count<=MAX_TRAVELERS?count:null;
}
export function pipPlanningChoices(question:string,activePlan:PlanningTurn[]|null=null):PipPlanningChoices{
 const turns=[...(activePlan??[]),{role:'user' as const,content:question}];
 let days:number|undefined,budget:PipPlanningChoices['budget'],mode:PipBudgetMode|undefined,startDate:string|undefined,travelerCount:number|undefined;
 let budgetSeen=false,scopedSeen=false,needsBudgetClarification=false,dateSeen=false,partySeen=false,needsDateClarification=false,needsPartyClarification=false;
 for(let i=turns.length-1;i>=0;i--){
  const turn=turns[i];if(turn.role!=='user')continue;
  const text=turn.content,previousQuestion=turns[i-1]?.role==='assistant'?turns[i-1].content:'';
  const duration=text.match(/\b(\d{1,3})(?:[ -](?:day|days))\b|(?<!\d)(\d{1,3})\s*天/u);
  const count=duration?Number(duration[1]||duration[2]):undefined;
  if(days===undefined&&count!==undefined&&count>=1&&count<=MAX_TRIP_DAYS)days=count;
  if(!dateSeen){
   const value=dateChoices(text,previousQuestion);
   if(value){dateSeen=true;startDate=value.startDate;
    if(value.needsDateClarification||value.days!==undefined&&days!==undefined&&days!==value.days)needsDateClarification=true;
    if(value.days!==undefined)days=value.days;
   }
  }
  if(!partySeen){
   const value=partyChoice(text,previousQuestion);
   if(value!==undefined){partySeen=true;if(value===null)needsPartyClarification=true;else travelerCount=value;}
  }
  if(!budgetSeen){
   const found=statedBudget(text,previousQuestion);
   if(found===scopedBudget)scopedSeen=true;
   else if(found!==undefined){budgetSeen=true;needsBudgetClarification=found===null;budget=found??undefined;}
  }
  if(!mode)mode=statedMode(text);
 }
 const rawScope=turns.filter(turn=>turn.role==='user').reduce((scope,turn)=>budgetScopeFromText(turn.content,scope),{} as BudgetScope);
 const scope=budget?validateBudgetScope(rawScope,budget.currency,travelerCount):undefined;
 return {...(budget&&rawScope.reserve&&rawScope.reserve.currency!==budget.currency?{needsReserveClarification:true as const}:{}),...(scope?{scope}:{}),...(days?{days}:{}),...(budget?{budget}:{}),...(mode?{mode}:{}),...(startDate?{startDate}:{}),...(travelerCount?{travelerCount}:{}),
  ...(needsBudgetClarification||scopedSeen&&!budgetSeen?{needsBudgetClarification:true as const}:{}),...(needsDateClarification?{needsDateClarification:true as const}:{}),...(needsPartyClarification?{needsPartyClarification:true as const}:{})};
}

/** This is the model-ingress path, not an editor for saved/user-reviewed data.
 * Keep the traveler's explicit budget/currency, but the model cannot prove
 * any stop price (including zero). A traveler can add a price in draft review
 * or use an actually sourced listing; those paths do not call this function. */
export function applyExplicitPipChoices(plan:ItineraryDraft,choices:PipPlanningChoices){
 const amount=choices.budget?.amount,currency=choices.budget?.currency;
 const {budgetScope:_modelScope,...cleanPlan}=plan;
 return {...cleanPlan,
  ...(amount!==undefined&&currency?{budget:amount,currency}:{}),
  ...(choices.startDate?{startDate:choices.startDate}:{}),
  ...(choices.travelerCount?{travelerCount:choices.travelerCount}:{}),
  ...(unsupportedModelGuarantee(plan.transport)?{transport:'Transport ideas need confirmation. Check official fares and schedules.'}:{}),
  ...(unsupportedModelGuarantee(plan.accommodation)?{accommodation:'Accommodation idea needs confirmation. Check the provider for availability and prices.'}:{}),
  days:plan.days.map(day=>({...day,items:day.items.map(item=>{
   // The model cannot confer event evidence. Preserve the time slot as a
   // replaceable suggestion, not a fictitious festival, price or venue.
   if((/(?:event|festival|concert|performance|exhibition|gig|音乐会|演出|节庆|展览)/iu.test(item.category)||datedModelEvent(item.title))&&!item.eventListing)
    return {title:'Free time · check Agenda for events',time:item.time,category:'Event',estimate:null};
   const {optionalUnpaidEstimateCurrency:_modelPriceEvidence,priceEvidence:_modelProvenance,...idea}=item;
   return {...idea,title:neutralModelTitle(item.title),estimate:null};
  })})),
  ...(choices.mode?{budgetAllocation:{mode:choices.mode}}:{}),
  ...(choices.scope?{budgetScope:choices.scope}:{}),
 };
}

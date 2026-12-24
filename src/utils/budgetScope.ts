import {currencyDecimals} from './tripCurrency.ts';

/** Explicit planning scope only. Missing values remain unknown; no model may set these. */
export type BudgetScope={accommodation?:'included'|'excluded'|'prepaid';airfare?:'included'|'excluded'|'prepaid';reserve?:{currency:string;minor:number};adults?:number;children?:number;mustDo?:string[]};
export function validateBudgetScope(value:unknown,currency:string,party?:number):BudgetScope|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 const row=value as BudgetScope,result:BudgetScope={};
 for(const key of ['accommodation','airfare'] as const)if(['included','excluded','prepaid'].includes(row[key]??''))result[key]=row[key];
 if(row.reserve?.currency===currency&&Number.isSafeInteger(row.reserve.minor)&&row.reserve.minor>=0&&row.reserve.minor<=999999999999)result.reserve={currency,minor:row.reserve.minor};
 if(typeof row.adults==='number'&&typeof row.children==='number'&&Number.isInteger(row.adults)&&Number.isInteger(row.children)&&row.adults>=0&&row.children>=0&&row.adults+row.children>=1&&row.adults+row.children<=6&&(party===undefined||row.adults+row.children===party)){result.adults=row.adults;result.children=row.children;}
 if(Array.isArray(row.mustDo))result.mustDo=[...new Set(row.mustDo.filter((s):s is string=>typeof s==='string'&&!!s.trim()&&s.length<=120).map(s=>s.trim()))].slice(0,8);
 return Object.keys(result).length?result:undefined;
}
export function budgetScopeFromText(text:string,prior:BudgetScope={}) {
 const scope:BudgetScope={...prior};
 // Conservative phrase recognition. "Paid" does not mean "outside this budget".
 for(const [key,words] of [['accommodation','(?:hotel|accommodation|lodging|住宿|酒店)'],['airfare','(?:airfare|flights?|机票)']] as const){
  const excluded=new RegExp(words+'\\s+(?:is |are )?(?:excluded|not included|outside (?:the |this )?budget)|(?:exclude|excluding|do not include|don.t include|not including)\\s+'+words+'|'+words+'(?:费用)?不(?:计入|包含在)预算','iu');
  const included=new RegExp(words+'\\s+(?:is |are )?included|(?:include|including)\\s+'+words+'|预算包含'+words,'iu');
  const paid=new RegExp(words+'\\s+(?:is |are |was |were )?(?:already paid|prepaid|paid for)|(?:already paid for|prepaid)\\s+'+words+'|'+words+'(?:已经|已)支付','iu');
  if(excluded.test(text))scope[key]='excluded';
  else if(included.test(text))scope[key]='included';
  else if(paid.test(text))scope[key]='prepaid';
 }
 const reserve=text.match(/(?:\bemergency reserve\b|\breserve\b|应急备用金)\s*(?:of|is|[:：=])?\s*([A-Z]{3})\s*((?:\d{1,3}(?:,\d{3})+|\d{1,10})(?:\.\d{1,4})?)(?![\d]|[.,]\d)/iu);
 if(reserve){
  const currency=reserve[1].toUpperCase(),precision=currencyDecimals(currency),minor=Math.round(Number(reserve[2].replace(/,/g,''))*10**precision);
  if((reserve[2].split('.')[1]?.length??0)<=precision&&Number.isSafeInteger(minor)&&minor>=0&&minor<=999999999999)scope.reserve={currency,minor};
 }
 const adults=text.match(/(?<!\d)(\d)\s*(?:adults?\b|成人)/iu),children=text.match(/(?<!\d)(\d)\s*(?:child(?:ren)?\b|kids?\b|儿童)/iu);
 if(adults&&children){scope.adults=Number(adults[1]);scope.children=Number(children[1]);}
 const mustDo=text.match(/(?:\bmust (?:visit|see|do)\b|必去|必须去)\s*[:：]?\s*([^;。\n,，]{1,120})/iu);
 if(mustDo)scope.mustDo=[...new Set([...(scope.mustDo??[]),mustDo[1].trim()])].slice(0,8);
 return scope;
}

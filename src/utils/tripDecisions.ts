import {reviewDayTimeConflicts} from './itineraryEditor.ts';

type Stop={id:string;time:string;setting:'indoor'|'outdoor'|'unknown'};
type RainEvidence={cityKey:string;localDate:string;source:string;probability:number};
type Amount={currency:string;minor:number};
type Receipt=Amount&{tripId:string};
export type DecisionInput={
 tripId:string;cityKey:string;localDate:string;stops:readonly Stop[];
 forecast?:RainEvidence;budget?:Amount;receipts:readonly Receipt[];
};
type Finding={
 status:'confirmed'|'risk'|'unknown';
 code:'time-overlap'|'time-unknown'|'rain-risk'|'weather-unknown'|'over-budget'|'budget-unknown'|'other-currencies';
 stopIds?:readonly string[];
 reason:string;
 evidence:Readonly<Record<string,string|number>>;
 options:readonly string[];
};
const validAmount=(a:Amount)=>/^[A-Z]{3}$/.test(a.currency)&&Number.isSafeInteger(a.minor)&&a.minor>=0;
const compareDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const rainThreshold=60;

// A read-only review. Unknown input never becomes a clean bill of health.
// The input is the daily peak of hourly precipitation probabilities, not a stop-time forecast.
export function reviewTripDecisions(input:DecisionInput):Finding[]{
 const findings:Finding[]=[];
 const timing=reviewDayTimeConflicts(input.stops);
 for(const overlap of timing.conflicts){
  const first=input.stops.find(s=>s.id===overlap.first)!,second=input.stops.find(s=>s.id===overlap.second)!;
  findings.push({status:'confirmed',code:'time-overlap',stopIds:[first.id,second.id],
   reason:'Two recorded start times coincide or overlap an explicitly timed slot.',
   evidence:{firstTime:first.time,secondTime:second.time},
   options:['Move one stop to a free time.','Keep the stops on different days.']});
 }
 if(timing.uncheckable.length) findings.push({status:'unknown',code:'time-unknown',stopIds:timing.uncheckable,
  reason:'An exact, same-day time was not available for these stops.',evidence:{uncheckedStops:timing.uncheckable.length},
  options:['Add exact times before checking for conflicts.']});
 const outdoors=input.stops.filter(s=>s.setting==='outdoor').map(s=>s.id);
 const forecast=input.forecast;
 if(outdoors.length){
  if(!forecast||!input.cityKey||forecast.cityKey!==input.cityKey||!compareDate(input.localDate)||forecast.localDate!==input.localDate||
    !forecast.source.trim()||!Number.isFinite(forecast.probability)||forecast.probability<0||forecast.probability>100){
   findings.push({status:'unknown',code:'weather-unknown',stopIds:outdoors,reason:'No usable rain forecast matches this destination and date.',
    evidence:{date:input.localDate},options:['Check the forecast nearer the day.','Keep an indoor option in reserve.']});
  }else if(forecast.probability>=rainThreshold){
   findings.push({status:'risk',code:'rain-risk',stopIds:outdoors,reason:'The peak hourly precipitation probability indicates a possible risk to outdoor stops, but the highest risk may be at a different time.',
    evidence:{rainProbabilityPercent:forecast.probability,thresholdPercent:rainThreshold,date:forecast.localDate,source:forecast.source},
    options:['Keep the outdoor stop with a backup.','Consider an indoor favorite and check its opening hours.']});
  }
 }
 const budget=input.budget;
 const receipts=input.receipts.filter(a=>a.tripId===input.tripId);
 if(!budget||!validAmount(budget)){
  findings.push({status:'unknown',code:'budget-unknown',reason:'There is no usable recorded budget for this trip.',evidence:{},options:['Set a trip budget when you are ready.']});
 }else{
  const comparable=receipts.filter(a=>a.currency===budget.currency);
  const total=comparable.reduce((sum,a)=>sum+a.minor,0);
  if(comparable.some(a=>!validAmount(a))||!Number.isSafeInteger(total)){
   findings.push({status:'unknown',code:'budget-unknown',reason:'Some linked expenses could not be safely totalled.',evidence:{currency:budget.currency},options:['Review the linked expenses and their original amounts.']});
  }else if(total>budget.minor){
   findings.push({status:'confirmed',code:'over-budget',reason:'Recorded trip expenses in the budget currency alone exceed the planned amount.',
    evidence:{currency:budget.currency,budgetMinor:budget.minor,actualMinor:total,overMinor:total-budget.minor},
    options:['Review linked expenses.','Adjust remaining plans or revise the budget yourself.']});
  }
  const otherCount=receipts.length-comparable.length;
  if(otherCount)findings.push({status:'unknown',code:'other-currencies',reason:'Other receipt currencies are kept separate; they cannot be included without an explicit conversion.',
   evidence:{budgetCurrency:budget.currency,otherCurrencyReceipts:otherCount},options:['Compare spending separately by currency.']});
 }
 return findings;
}

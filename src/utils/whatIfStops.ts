import {isPlannedExpense} from './tripPlan.mjs';
import {isUnpinnedMealSlot} from './whatIfMealWindows.ts';
import {type EditableActivity,type SavedItinerary} from './pipItinerary.mjs';
import {stopWeatherSetting} from './tripDecisionEvidence.ts';
import type {DecisionInput} from './tripDecisions.ts';
import type {TripLifecycle} from './tripLifecycle.mjs';
import type {Expense} from './tripPlan.mjs';
import {whatIfDay,whatIfStopStarted,protectedWhatIfDay} from './whatIfDay.ts';
import type {SimulationContext} from './whatIfSimulation.ts';

type Scope=Pick<TripLifecycle,'stage'|'visits'|'reviewedDates'>;
type Ready={status:'ready';items:EditableActivity[];summary:string;details?:string[];previewOnly?:string};
export type WhatIfStopProposal=Ready|{status:'unavailable';reason:string};
type RainEvidence={cityKey?:string;forecast?:DecisionInput['forecast'];expenses?:readonly Expense[];outdoorId?:string;affectedIds?:readonly string[];conditionLabel?:string};
const protectedLabel=/\b(?:reservations?|bookings?|booked|reserved|appointments?|prepaid|pre[ -]?paid|non[ -]?refundable|paid|fixed|locked|tickets?|check[ -]?in|check[ -]?out)\b/i;
const fixedCategory=/^(?:events?|lodging|accommodation|hotels?|airport|flights?|transport)$/i;
const meals=/^(?:breakfast|lunch|dinner|meal|food|snack|restaurant|cafe|café)$/i;

function evidenceWords(text:string){
 return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')??'';
}

/** Unified priority and protection for every decision scenario. Must-visit
 * activities are deliberately protected against automatic retiming as well
 * as removal; travellers can edit their requested itinerary themselves. */
export type StopPriority={kind:'fixed'|'must-visit'|'flexible';reason?:string};
export function stopPriority(item:EditableActivity,life:Scope,c:SimulationContext,plan?:SavedItinerary,date?:string,expenses:readonly Expense[]=[],options:{ignoreElapsed?:boolean}={}):StopPriority{
 const fixed=(reason:string):StopPriority=>({kind:'fixed',reason});
 if(isUnpinnedMealSlot(item))return fixed('This meal break stays in the plan.');
 if(date&&!options.ignoreElapsed&&whatIfStopStarted(item,date,c))return fixed('This stop has started or has no confirmed local start time.');
 if(item.eventListing)return fixed('The dated event stays at its saved time.');
 if(life.visits.some(visit=>visit.id===item.id))return fixed('A recorded visit stays unchanged.');
 if(fixedCategory.test(item.category.trim()))return fixed('This scheduled event, accommodation or transport arrangement stays unchanged.');
 if(protectedLabel.test(item.category)||protectedLabel.test(item.title))return fixed('This fixed or booking-related stop stays unchanged.');
 if(plan&&date&&expenses.some(e=>{
  if(e.itineraryId!==plan.id&&e.itineraryId!==undefined)return false;
  if(isPlannedExpense(e)||!(e.amount>0))return false;
  const name=evidenceWords(e.name);
  // Receipts do not carry stop IDs. Protect exact/clear name matches regardless
  // of payment date, and ambiguous same-day trip tickets. Never edit receipts.
  const names=[item.title,item.place?.name??''].map(evidenceWords).filter(Boolean);
  return names.some(stop=>stop===name||
   [...stop].length>=4&&((' '+name+' ').includes(' '+stop+' ')))||e.day===date&&e.category==='Tickets';
 }))return fixed('A recorded payment may be linked to this stop.');
 if(plan?.budgetScope?.mustDo?.some(name=>[item.title,item.place?.name??''].some(candidate=>evidenceWords(candidate)!==''&&evidenceWords(candidate)===evidenceWords(name))))return {kind:'must-visit',reason:'This is a requested must-do activity.'};
 if(c.lockedIds.includes(item.id))return fixed('This stop is fixed.');
 return {kind:'flexible'};
}

export function stopChangeProtection(item:EditableActivity,life:Scope,c:SimulationContext,plan?:SavedItinerary,date?:string,expenses:readonly Expense[]=[],options:{ignoreElapsed?:boolean}={}){
 return stopPriority(item,life,c,plan,date,expenses,options).reason;
}

function simulationDay(plan:SavedItinerary,life:Scope,c:SimulationContext){
 const selected=whatIfDay(plan,life,c);
 if(!selected||new Set(plan.days.map(day=>day.id)).size!==plan.days.length)return null;
 const ids=plan.days.flatMap(day=>day.items.map(item=>item.id));
 if(ids.some(id=>!id)||new Set(ids).size!==ids.length)return null;
 return selected;
}

const protectedDay={status:'unavailable',reason:protectedWhatIfDay} as const;
const countLabel=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;

export function proposeRain(plan:SavedItinerary,life:Scope,c:SimulationContext,evidence:RainEvidence={}):WhatIfStopProposal {
 const selected=simulationDay(plan,life,c);
 if(!selected)return protectedDay;
 const {day,date}=selected;
 const forecast=evidence.forecast;
 const usableForecast=forecast&&evidence.cityKey&&forecast.cityKey===evidence.cityKey&&forecast.localDate===date&&
  forecast.source.trim()&&Number.isFinite(forecast.probability)&&forecast.probability>=0&&forecast.probability<=100;
 const detailWeather=evidence.conditionLabel??(usableForecast
  ?`Rain scenario · ${forecast.probability}% peak hourly chance in the destination forecast. Not a forecast for individual stops.`
  :'Assuming rain for this scenario. No matching forecast has been verified.');
 const knownOutdoor=day.items.filter(item=>{
  const setting=stopWeatherSetting(item.category);
  return setting==='outdoor'||(setting==='unknown'&&item.id===evidence.outdoorId&&c.movableIds.includes(item.id));
 });
 const optional=knownOutdoor.filter(item=>(!evidence.affectedIds||evidence.affectedIds.includes(item.id))&&!meals.test(item.category.trim())&&!stopChangeProtection(item,life,c,plan,date,evidence.expenses));
 if(!optional.length)return {status:'unavailable',reason:knownOutdoor.length
  ?'Keep your current stops. No flexible outdoor visit was identified in the affected time.'
  :'No outdoor stops are identified. You can pick one to preview.'};
 // There is no verified opening-hours/category evidence in generic Favorites.
 // Leave time open; do not add an unverified venue or empty the day.
 const omitted=new Set(optional.map(item=>item.id));
 const retained=day.items.filter(item=>!omitted.has(item.id));
 const indoors=retained.filter(item=>stopWeatherSetting(item.category)==='indoor');
 const protectedOutdoor=knownOutdoor.length-optional.length;
 const details=[detailWeather,
  ...(indoors.length?['Indoor stops kept: '+indoors.map(item=>item.title).join(', ')+'.']:[]),
  ...(protectedOutdoor?['Fixed outdoor stops remain. Check the conditions with the organisers.']:[]),
  'No replacement venue was added without verified opening hours.'];
 if(!retained.length)return {status:'ready',items:retained,summary:'Leave affected outdoor time open.',details,
  previewOnly:'No indoor or fixed stops would remain. Add a confirmed indoor option in My Itinerary first.'};
 return {status:'ready',items:retained,
  summary:`Leave time open instead of ${countLabel(optional.length,'outdoor stop','outdoor stops')}.`,details};
}

export function proposeSkip(plan:SavedItinerary,life:Scope,c:SimulationContext,stopId:string,expenses:readonly Expense[]=[]):WhatIfStopProposal {
 const selected=simulationDay(plan,life,c);
 if(!selected)return protectedDay;
 const {day,date}=selected;
 const stop=day.items.find(item=>item.id===stopId);
 if(!stop)return {status:'unavailable',reason:'Choose a stop from this day.'};
 const protection=stopChangeProtection(stop,life,c,plan,date,expenses);
 if(protection)return {status:'unavailable',reason:protection+' Choose another stop.'};
 if(day.items.length===1)return {status:'unavailable',reason:'This is the only stop. Add another stop to compare the remaining day.'};
 return {status:'ready',items:day.items.filter(item=>item.id!==stopId),summary:`Skip ${stop.title}.`,
  details:['Other stops keep their scheduled times. Recorded spending and bookings are unchanged.']};
}

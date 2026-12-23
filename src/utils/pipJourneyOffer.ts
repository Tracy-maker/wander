import {readJourneyContext} from './journeyContext.ts';
import {parseStoredTrip,STORAGE,money} from './tripPlan.mjs';
import {tripReportSpending} from './tripInsights.ts';
import {tripReviewClock} from './tripLifecycle.mjs';

type Reader=Pick<Storage,'getItem'>;
/** Quiet, local advice shown only inside an opened chat. No provider call or
 * private data sent to a model; no fabricated alert when records are absent. */
export function pipJourneyOffer(path:string,search:string,storage:Reader,session?:Reader,now=new Date()){
 try{
  const ctx=readJourneyContext(path,search,storage,session,now);
  if(!ctx||ctx.status==='completed'||!ctx.city)return null;
  const today=tripReviewClock(ctx.city.zone,now).today;
  if(ctx.endDate<today)return null;
  const report=tripReportSpending(ctx.plan,parseStoredTrip(storage.getItem(STORAGE)).trip.expenses,today);
  const budget=report.budget;
  if(!budget||budget.balance===undefined||budget.balance>=0)return null;
  const amount=money(-budget.balance,budget.currency)+' '+budget.currency;
  return {text:'A little heads-up: recorded '+budget.currency+' spending alone is '+amount+' over this trip’s planned budget. Want to look at a lighter plan?',to:'/trip/pip/'+encodeURIComponent(ctx.tripId)+'?'+new URLSearchParams({view:'what-if',date:ctx.date,pipScenario:'spend'}),action:'Review spending options'};
 }catch{return null;}
}

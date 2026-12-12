export const usageConsentKey='wanderwhiz.local-usage-consent.v1';
export const usageCountersKey='wanderwhiz.local-usage-counts.v1';
export const localUsageEvent='wander-local-usage-changed';
export const usageActions=['manual_plan_created','pip_plan_ready','pip_plan_saved','expense_logged'] as const;
export type UsageAction=(typeof usageActions)[number];
type Readable=Pick<Storage,'getItem'>;
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const cap=100000;
const labels:Record<UsageAction,string>={
 manual_plan_created:'Manual plans created',pip_plan_ready:'Pip drafts prepared',pip_plan_saved:'Pip drafts saved',expense_logged:'Expenses logged'
};
export const usageLabel=(action:UsageAction)=>labels[action];
export function usageEnabled(storage:Readable){try{return storage.getItem(usageConsentKey)==='yes';}catch{return false;}}
export function readUsage(storage:Readable):Partial<Record<UsageAction,number>>{
 if(!usageEnabled(storage))return {};
 try{
  const raw=JSON.parse(storage.getItem(usageCountersKey)??'{}');
  return Object.fromEntries(usageActions.flatMap(key=>{
   const n=raw?.[key];
   return Number.isSafeInteger(n)&&n>=0&&n<=cap?[[key,n]]:[];
  }));
 }catch{return {};}
}
function notify(){if(typeof window!=='undefined')window.dispatchEvent(new Event(localUsageEvent));}
export function setLocalUsage(storage:Store,enabled:boolean){
 try{
  if(enabled){storage.removeItem(usageCountersKey);storage.setItem(usageConsentKey,'yes');}
  else{storage.removeItem(usageConsentKey);storage.removeItem(usageCountersKey);}
  notify();return true;
 }catch{return false;}
}
export function countUsage(action:UsageAction,storage?:Store){
 if(!usageActions.includes(action)||(!storage&&typeof window==='undefined'))return;
 try{
  const s=storage??window.localStorage;
  if(!usageEnabled(s))return;
  const counts=readUsage(s);counts[action]=Math.min(cap,(counts[action]??0)+1);
  s.setItem(usageCountersKey,JSON.stringify(counts));
  notify();
 }catch{/* Diagnostics cannot block a trip or expense. */}
}

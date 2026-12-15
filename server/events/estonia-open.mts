import data from './data/estonia-open.json' with {type:'json'};
import {estoniaTargetCity} from './estonia-open-spec.mts';
import {addDays,localDate} from '../../src/utils/eventCities.mjs';
import type {EventBatch,EventRange,FoundEvent} from './providers.mts';

export {estoniaOpenName} from './estonia-open-spec.mts';
export const estoniaCheckedOn=data.checkedOn;
function eligibleRows(range:EventRange,today:string){
 const city=estoniaTargetCity(range);
 // The source publishes monthly, not live. Retire an unreviewed stale artifact.
 if(!city||today<data.checkedOn||today>addDays(data.checkedOn,35))return [];
 return data.events.filter(r=>r.city===city&&r.event.start<=range.to&&r.event.end>=range.from);
}
export function isEstoniaOpenRange(range:EventRange,now=new Date()){
 return eligibleRows(range,localDate('Europe/Tallinn',now)).length>0;
}
export async function estoniaOpenEvents(range:EventRange,now=new Date()):Promise<EventBatch>{
 const events:FoundEvent[]=eligibleRows(range,localDate('Europe/Tallinn',now)).map(r=>({...r.event,cost:'unknown'}));
 return {events,partial:false,limitedScope:true};
}

import snapshot from './data/quebec-tourism-events.json' with {type:'json'};
import {offlineRegionalEvents} from './offline-regional-events.mts';
import type {EventBatch,EventRange} from './providers.mts';

export const quebecTourismName='Québec Ministry of Tourism (reviewed open-data snapshot)';
const batch=offlineRegionalEvents(snapshot,{
 id:'quebec-tourism',name:quebecTourismName,publisherLink:false,
 credits:row=>row.publisher+' · CC BY 4.0 · Provincial source updated '+snapshot.sourceUpdatedOn+
  '; organiser date and venue checked '+snapshot.checkedOn+'. Confirm admission and time with the organiser.',
});
export function quebecTourismProvider(range:EventRange,now:Date):{name:string;run:()=>EventBatch}|null{
 if(range.country!=='CA'||range.zone!=='America/Toronto'||(range.admin&&range.admin!=='CA-QC'))return null;
 const reviewed=batch(range,now);
 return reviewed.events.length?{name:quebecTourismName,run:()=>reviewed}:null;
}

import parksSnapshot from './data/nyc-parks-events.json' with {type:'json'};
import snapshot from './data/madrid-municipal-events.json' with {type:'json'};
import {offlineRegionalEvents} from './offline-regional-events.mts';
import type {EventBatch,EventRange} from './providers.mts';

/** Registry for small municipal exports. Data adapters run offline, never on a visitor's request. */
const municipalSources=[{
 id:'madrid-municipal',
 name:'Madrid City Council (open-data snapshot)',
 snapshot,
},{
 id:"nyc-parks",name:"NYC Parks (open-data snapshot)",snapshot:parksSnapshot,
}];
const adapters=municipalSources.map(({id,name,snapshot})=>offlineRegionalEvents(snapshot,{
 id,name,publisherLink:false,
 credits:()=>snapshot.publisher+' · Municipal catalogue updated '+snapshot.sourceUpdatedOn+'; WanderWhiz snapshot checked '+snapshot.checkedOn+
   '. Exact dates and venues were selected from the city calendar. Confirm details and admission with the organiser.',
}));
export const municipalEventSourceName='Municipal open events';
export function municipalEventBatch(range:EventRange,now=new Date()):EventBatch{
 return {events:adapters.flatMap(read=>read(range,now).events),partial:false,limitedScope:true};
}

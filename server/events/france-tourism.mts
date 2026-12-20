import snapshot from './data/france-tourism-events.json' with {type:'json'};
import {offlineRegionalEvents} from './offline-regional-events.mts';

export const franceTourismName='DATAtourisme (open-data snapshot)';
export const franceTourismBatch=offlineRegionalEvents(snapshot,{
 id:'datatourisme',name:franceTourismName,publisherLink:true,
 credits:row=>row.publisher+' via DATAtourisme · Licence Ouverte 2.0 · Source updated '+row.updatedOn+
  '. Offline snapshot checked '+snapshot.checkedOn+'; confirm changes and admission with the tourist office.',
});

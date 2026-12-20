import snapshot from './data/taiwan-culture-events.json' with {type:'json'};
import {offlineRegionalEvents} from './offline-regional-events.mts';

export const taiwanCultureName='Taiwan Ministry of Culture (open-data snapshot)';
export const taiwanCultureBatch=offlineRegionalEvents(snapshot,{
 id:'taiwan-culture',name:taiwanCultureName,publisherLink:false,
 credits:row=>row.publisher+' · Open Government Data License 1.0 · Offline snapshot checked '+snapshot.checkedOn+
  '. Confirm changes and admission with the organiser.',
});

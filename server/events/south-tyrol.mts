import snapshot from './data/south-tyrol-events.json' with {type:'json'};
import {offlineRegionalEvents} from './offline-regional-events.mts';

export const southTyrolEventsName='South Tyrol Open Data Hub (CC0)';
export const southTyrolEvents=offlineRegionalEvents(snapshot,{
 id:'south-tyrol',name:southTyrolEventsName,publisherLink:false,
 credits:row=>row.publisher+' · CC0 · Source updated '+row.updatedOn+
  '. Venue and date reviewed '+snapshot.checkedOn+'. Confirm admission and changes with the organiser.',
});

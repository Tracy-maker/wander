import {publishedMunicipalSources} from './municipal-registry.generated.mts';
import {offlineRegionalEvents} from './offline-regional-events.mts';
import type {EventBatch,EventRange} from './providers.mts';

const empty=():EventBatch=>({events:[],partial:false,limitedScope:true});
type Source=typeof publishedMunicipalSources[number];
export function createMunicipalRegistry(sources:readonly Source[]){
 return sources.map(source=>{
  const [south,north,west,east]=source.bounds;
  const read=offlineRegionalEvents(source.snapshot,{
   id:source.id,name:source.name,publisherLink:false,
   ...(source.matching==='geographic'?{matching:{kind:'geographic',bounds:[{south,north,west,east}]}}:{}),
   credits:()=>source.snapshot.publisher+' · Published '+source.snapshot.sourceUpdatedOn+'; snapshot checked '+source.snapshot.checkedOn+
    '. Exact dates and venues were selected from the official calendar. Confirm details and admission with the organiser.',
  });
  return {id:source.id,policy:source.policy,read:(range:EventRange,now:Date)=>
   range.admin&&source.admin.length&&!source.admin.includes(range.admin)?empty():read(range,now)};
 });
}
const sources=createMunicipalRegistry(publishedMunicipalSources);
export const municipalEventSourceName='Municipal open events';
export function municipalEventBatch(range:EventRange,now=new Date()):EventBatch{
 return {...empty(),events:sources.filter(source=>source.policy==='additional').flatMap(source=>source.read(range,now).events)};
}
export function municipalBackup(id:string,range:EventRange,now=new Date()):EventBatch{
 const source=sources.find(x=>x.id===id&&x.policy==='outage-only');
 return source?.read(range,now)??empty();
}

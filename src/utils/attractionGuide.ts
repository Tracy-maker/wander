import type {MappedPlace, MapPoint} from './discovery.mjs';
import {coordinate} from './mapData.mjs';
import {rankPlaces,placePhotoCandidates} from './discovery.mjs';
export function admission(value: unknown){return value==='free'||value==='paid'?value:'unknown';}
export function admissionFromFee(fee: unknown){return fee==='no'?'free':fee==='yes'?'paid':'unknown';}
// Tourism relevance is not a review score. Official guide membership and recognizable attraction types outrank incidental local facilities.
export function attractionPriority(p: MappedPlace){
 const name=String(p.name||''),kind=String(p.kind||''),summary=String(p.summary||'');
 if(p.dissolved||/^(?:list of|parks and gardens of|tourism in|history of|parks in|museums in)\b/i.test(name)||/\b(?:demolished|defunct|permanently closed)\b/i.test(summary))return -100;
 if(p.officialRecommendation||p.curated)return 5;
 if(/\b(?:national park|botanic(?:al)? garden|zoo|aquarium|theme park|wildlife park|nature reserve|beach|castle|palace|waterfall|observation tower|historic railway|scenic railway)\b/i.test(name)||/^(?:zoo|aquarium|theme_park|nature_reserve|beach|waterfall|castle|palace|viewpoint)$/.test(kind))return 4;
 if(/\b(?:community park|reserve|playground|sports ground|dog park|anatomy|dental|anaesthetic|physics museum|banking museum)\b/i.test(name))return 0;
 if(p.guideListing||p.landmark||p.wikidata||/^(?:gallery|attraction|monument|temple|shrine|cathedral)$/.test(kind))return 3;
 if(/museum|gallery/i.test(name+' '+kind))return 2;
 if(kind==='park'||kind==='garden')return 1;
 return 2;
}
export function compareAttractionQuality(a: MappedPlace & {distance?: number},b: MappedPlace & {distance?: number}){return attractionPriority(b)-attractionPriority(a)||((b.recentViews??-1)-(a.recentViews??-1))||Number(Boolean(b.guidePhoto||placePhotoCandidates(b).length))-Number(Boolean(a.guidePhoto||placePhotoCandidates(a).length))||((a.distance??0)-(b.distance??0));}
export function guidePlaces(rows: unknown,center: MapPoint,{rating='',sort='free',cost='all',radius=10}={}){
 const ranked=rankPlaces(rows,center,{rating,sort:sort==='free'?'recommended':sort}).filter(p=>attractionPriority(p)>=0&&p.distance<=radius&&(cost==='all'||admission(p.admission)===cost));
 if(sort==='recommended'||sort==='free')ranked.sort(compareAttractionQuality);
 const order={free:0,unknown:1,paid:2};
 return sort==='free'?ranked.sort((a,b)=>order[admission(a.admission)]-order[admission(b.admission)]):ranked;
}
export function directionsLink(place: Pick<MappedPlace,'latitude'|'longitude'>,mode='walking'){
 const p=coordinate(place.latitude,place.longitude);
 if(!p||!['walking','transit','driving','bicycling'].includes(mode))return null;
 return 'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination:p.lat+','+p.lng,travelmode:mode});
}
export function photoSearchLink(place: Pick<MappedPlace,'latitude'|'longitude'|'name'>){return 'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:place.name+' '+place.latitude+','+place.longitude});}

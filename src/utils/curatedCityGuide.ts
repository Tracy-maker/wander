import type {GuidePlace} from './eventCities.mjs';
import {distanceKm} from './discovery.mjs';
// Curated, tourism-guide-backed recommendations. No invented ratings, prices or photographs.
type CityGuideEntry = {center: [number,number]; url: string; rows: [string,string,string,string?][]};
const catalog: Record<string,CityGuideEntry>={
 Tokyo:{center:[35.6762,139.6503],url:'https://www.gotokyo.org/en/see-and-do/attractions/index.html',rows:[
 ['Sensoji Temple','temple','Historic Buddhist temple in Asakusa.'],['Tokyo Tower','viewpoint','Landmark observation tower in Minato.'],['Meiji Jingu','shrine','Shinto shrine set in a wooded precinct.'],['Ueno Park','park','Large cultural park with museums and gardens.'],['Tokyo National Museum','museum','Explore Japanese and Asian art and cultural heritage.'],['Shibuya Scramble Crossing','landmark','Iconic pedestrian crossing in Shibuya.'],['Tokyo Skytree','viewpoint','Observation tower with panoramic city views.'],['Yoyogi Park','park','Green space near Harajuku.']]},
 Geelong:{center:[-38.1499,144.3617],url:'https://www.visitgeelongbellarine.com.au/geelong-surrounds/waterfront',rows:[
 ['Eastern Beach Reserve','beach','Historic waterfront swimming and recreation area.'],['Geelong Botanic Gardens','garden','Discover collections of plants and garden walks.'],['National Wool Museum','museum','Explore the city’s wool industry heritage.'],['Carousel Geelong','attraction','Historic carousel on the waterfront.'],['Bollard Trail','art','Follow painted figures along the waterfront.'],['Cunningham Pier','landmark','Walk along Geelong’s waterfront pier.'],['Geelong Gallery','gallery','Regional art gallery with historic and contemporary art.','https://www.visitgeelongbellarine.com.au/things-to-do/family-activities']]},
 Ballarat:{center:[-37.5622,143.8503],url:'https://www.visitballarat.com.au/things-to-do/attractions',rows:[
 ['Sovereign Hill','museum','Living museum of the gold rush era.'],['Lake Wendouree','lake','Lakeside walks and recreation.','https://www.visitballarat.com.au/explore/lake-wendouree'],['Ballarat Botanical Gardens','garden','Historic gardens beside Lake Wendouree.'],['Ballarat Wildlife Park','zoo','Meet Australian wildlife in a bushland setting.'],['Eureka Centre','museum','Learn about the Eureka Stockade.','https://www.visitballarat.com.au/stories/20-things-to-do-in-ballarat-for-under-20'],['Ballarat Tramway Museum','museum','Discover heritage trams.','https://www.visitballarat.com.au/explore/ballarat-tramway-museum']]},
 Bendigo:{center:[-36.757,144.279],url:'https://www.visitbendigo.com.au/things-to-do/',rows:[
 ['Central Deborah Gold Mine','museum','Explore the city’s mining heritage.'],['Bendigo Art Gallery','gallery','Discover regional and international artworks.'],['Golden Dragon Museum','museum','Learn about Chinese Australian cultural heritage.'],['Bendigo Tramways','attraction','Heritage sightseeing trams.'],['Lake Weeroona','lake','A scenic lake and walking area.'],['Sacred Heart Cathedral','cathedral','Historic cathedral and architectural landmark.','https://www.visitbendigo.com.au/things-to-do/bendigo-weekend-itinerary']]},
 Torquay:{center:[-38.333,144.322],url:'https://visitgreatoceanroad.org.au/torquaylife/local-attractions/',rows:[
 ['Australian National Surfing Museum','museum','Discover the history of surfing.'],['Bells Beach','beach','Famous surf beach and coastal scenery.','https://visitgreatoceanroad.org.au/torquaylife/'],['Torquay Front Beach','beach','A sheltered coastal beach.'],['Point Danger Marine Sanctuary','nature','Coastal marine environment.'],['Surf Coast Walk','trail','Scenic coastal walking route.'],['Point Danger Lookout','viewpoint','Views across the coastline.','https://visitgreatoceanroad.org.au/Itineraries/things-to-see-do-between-melbourne-and-the-12-apostles/']]}
};
export function curatedAttractions(point: {lat: number; lng: number}): GuidePlace[]{
 const match=Object.entries(catalog).find(([,c])=>distanceKm(point,{lat:c.center[0],lng:c.center[1]})<=5);
 if(!match)return [];
 const [city,c]=match;
 return c.rows.map(([name,kind,summary,url],i)=>({id:'guide:'+city+':'+i,name,kind,summary,address:city,guideUrl:url||c.url,admission:'unknown',rating:null,curated:true}));
}
const aliases: Record<string,string>={'easternbeachreserve':'easternbeach','easternbeachvictoria':'easternbeach','sensoji':'sensojitemple','meijishrine':'meijijingu','shibuyacrossing':'shibuyascramblecrossing','geelongcarousel':'carouselgeelong'};
export const attractionKey=(name: unknown)=>{const k=String(name||'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'');return aliases[k]||k;};
export const formerAttraction=(p: Pick<GuidePlace,'name'|'summary'|'description'|'kind'>)=>/\b(?:defunct|demolished|permanently closed|former (?:amusement|theme) park|former (?:zoo|aquarium|museum))\b/i.test([p.name,p.summary,p.description,p.kind].join(' '))||/\(\d{4}\s*[–—-]\s*\d{4}\)/.test(p.summary||'');
export function mergeRecommendations(curated: GuidePlace[],live: GuidePlace[]){
 live=live.filter(p=>!formerAttraction(p));
 const seen=new Set(),entities=new Set(),result=[];
 for(const row of curated){
  const match=live.find(p=>attractionKey(p.name)===attractionKey(row.name));const merged=match?{...row,...match,id:row.id,guideUrl:row.guideUrl,summary:match.summary||row.summary,curated:true}:row;
  result.push(merged);seen.add(attractionKey(row.name));if(merged.wikidata)entities.add(merged.wikidata);
 }
 for(const p of live){const k=attractionKey(p.name);if(!k||seen.has(k)||(p.wikidata&&entities.has(p.wikidata)))continue;seen.add(k);if(p.wikidata)entities.add(p.wikidata);result.push(p);}
 return result.sort((a,b)=>(b.recentViews??-1)-(a.recentViews??-1)).slice(0,10);
}

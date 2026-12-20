import type {MapPoint} from './discovery.mjs';
import {distanceKm} from './discovery.mjs';
// Official tourism guide selections. Coordinates identify the destination, not a route or ticket entrance.
const guide='https://www.visitmelbourne.com/regions/melbourne/see-and-do/';
const nature='https://www.visitmelbourne.com/regions/yarra-valley-and-dandenong-ranges/see-and-do/';
const rows: [string,number,number,string,string,string,string][]=[
 ['Royal Botanic Gardens Melbourne',-37.8304,144.9796,'garden','Royal Botanic Gardens, Melbourne',guide,'free'],
 ['National Gallery of Victoria',-37.8226,144.9691,'gallery','National Gallery of Victoria',guide,'unknown'],
 ['Federation Square',-37.8179,144.9691,'landmark','Federation Square',guide,'unknown'],
 ['Melbourne Zoo',-37.7844,144.9515,'zoo','Melbourne Zoo',guide,'unknown'],
 ['St Kilda Pier',-37.8637,144.9696,'landmark','St Kilda Pier',guide,'unknown'],
 ['Melbourne Museum',-37.8033,144.9717,'museum','Melbourne Museum',guide,'unknown'],
 ['Werribee Open Range Zoo',-37.9225,144.6629,'zoo','Werribee Open Range Zoo',guide,'unknown'],
 ['Werribee Park and Mansion',-37.9271,144.6694,'landmark','Werribee Park',guide,'unknown'],
 ['Puffing Billy Railway (Belgrave)',-37.9093,145.3551,'attraction','Puffing Billy Railway',nature,'unknown'],
 ['Dandenong Ranges Botanic Garden',-37.8534,145.3730,'garden','Dandenong Ranges Botanic Garden',nature,'unknown'],
 ['Dandenong Ranges National Park',-37.860,145.340,'nature_reserve','Dandenong Ranges National Park',nature,'unknown']
];
// Keep the destination authority and independently checked map evidence together.
const reviewed=[{
 id:'official:bolivia:mirador-la-cruz',name:'Mirador de la Cruz',latitude:-14.4477850,longitude:-67.5252244,
 kind:'viewpoint',article:'',guideUrl:'https://rurrenabaquemadidipampas.com.bo/atraccion/urbano-rurrenabaque',
 website:'https://www.openstreetmap.org/node/4281152328',admission:'unknown',rating:null,officialRecommendation:true,
 landmark:true,source:'Rurrenabaque destination guide · © OpenStreetMap contributors',
}];
export function officialNearbyAttractions(point: MapPoint,radius: number){
 return [...rows.map(([name,latitude,longitude,kind,article,guideUrl,admission],i)=>({id:'official:melbourne:'+i,name,latitude,longitude,kind,article,guideUrl,admission,rating:null,officialRecommendation:true,landmark:true,source:'Visit Victoria tourism guide'})),...reviewed].filter(p=>distanceKm(point,p)<=radius);
}

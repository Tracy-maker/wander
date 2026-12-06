import {coordinate} from '../src/utils/mapData.mjs';
import {normalizeEventCity,nearbyChoices} from '../src/utils/eventCities.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
const cache=new Map();
export async function discoverNearbyCities(q,{fetchImpl=fetch}={}){
 const point=coordinate(q.lat,q.lng),zone=typeof q.zone==='string'?q.zone:'UTC',country=/^[A-Z]{2}$/.test(q.country||'')?q.country:'';
 const city=point&&normalizeEventCity({...point,name:'Selected destination',zone,country});
 if(!city)throw Object.assign(Error('Invalid city'),{status:400});
 const key=[point.lat.toFixed(2),point.lng.toFixed(2),zone,country].join(':');const old=cache.get(key);if(old&&old.until>Date.now())return old.data;
 let extra=[];try{
  const query='[out:json][timeout:7];node(around:180000,'+point.lat+','+point.lng+')[place~"^(city|town)$"][name];out 100;';
  const r=await fetchImpl('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'WanderWhiz/1.0 (https://wander-liard.vercel.app)'},body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(9000)});
  if(!r.ok)throw Error('Unavailable');const d=await r.json();
  extra=(Array.isArray(d.elements)?d.elements:[]).flatMap(e=>{const p=coordinate(e.lat,e.lon),t=e.tags||{};if(!p||!['city','town'].includes(t.place)||!t.name)return [];return [{...p,name:t['name:en']||t.name,zone,country:/^[A-Z]{2}$/.test(t['addr:country']||'')?t['addr:country']:'',population:Number(t.population)||0}];}).filter(c=>distanceKm(point,c)>8&&distanceKm(point,c)<=180).sort((a,b)=>b.population-a.population).slice(0,40);
 }catch{}
 const data={cities:nearbyChoices(city,extra)};
 if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(key,{data,until:Date.now()+300000});return data;
}

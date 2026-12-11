import {coordinate,normalizeOsm} from '../src/utils/mapData.mjs';
import {distanceKm} from '../src/utils/discovery.mjs';
import {isExploreCategory} from '../src/utils/exploreCategories.mjs';

const TAGS={
 nature:[['leisure','park|garden|nature_reserve'],['boundary','national_park']],
 culture:[['tourism','museum|gallery']],
 landmarks:[['tourism','attraction|viewpoint'],['historic','castle|fort|palace|monument|memorial|archaeological_site'],['man_made','lighthouse']],
 groceries:[['shop','supermarket|convenience']],toilets:[['amenity','toilets']],
 pharmacies:[['amenity','pharmacy']],fuel:[['amenity','fuel']],parking:[['amenity','parking']],
 laundry:[['shop','laundry']],cash:[['amenity','atm']]
};
const fallback={toilets:'Public toilet',parking:'Public parking',cash:'ATM',fuel:'Petrol station',pharmacies:'Pharmacy',laundry:'Laundromat'};
const restricted=['private','no','customers','permit','residents'];
export function exploreQuery(point,radius,category){
 if(!coordinate(point?.lat,point?.lng)||!Number.isInteger(radius)||radius<1||radius>50||!isExploreCategory(category))throw Error('Invalid category search.');
 const around='(around:'+radius*1000+','+point.lat+','+point.lng+');';
 const access='["access"!~"^('+restricted.join('|')+')$"]["disused"!="yes"]["abandoned"!="yes"]';
 const named=Object.hasOwn(fallback,category)?'':'["name"]';
 return '[out:json][timeout:6][maxsize:67108864];('+TAGS[category].map(([key,values])=>'nwr["'+key+'"~"^('+values+')$"]'+access+named+around).join('')+');out center;';
}
export function normalizeExplore(data,point,radius,category){
 if(!isExploreCategory(category)||!Array.isArray(data?.elements)||data.remark)throw Error('Invalid category results.');
 const result=data.elements.flatMap(row=>{
  const tags=row?.tags;
  if(!tags||restricted.includes(tags.access)||tags.disused==='yes'||tags.abandoned==='yes')return [];
  const match=TAGS[category].find(([key,values])=>values.split('|').includes(tags[key]));
  const name=tags.name||tags.brand||tags.operator||fallback[category];
  return match&&name?[{...row,tags:{...tags,name,amenity:tags[match[0]]}}]:[];
 });
 return normalizeOsm({elements:result}).map(p=>({...p,distance:distanceKm(point,p)}))
  .filter(p=>p.distance<=radius).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name)).slice(0,60);
}
export async function searchExploreCategory(point,radius,category,fetcher=fetch){
 const query=exploreQuery(point,radius,category);
 for(const endpoint of ['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter']){
  try{
   const params=new URLSearchParams({data:query});
   const r=await fetcher(endpoint+'?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (https://wander-liard.vercel.app)'},signal:AbortSignal.timeout(7500)});
   if(r.ok)return normalizeExplore(await r.json(),point,radius,category);
  }catch{}
 }
 throw Object.assign(Error('This map category is temporarily unavailable. Try again shortly.'),{status:503});
}

import {coordinate,normalizePlaces,filterPlaces,safeLink} from './mapData.mjs';
export const CUISINES=[['','All cuisines'],['korean','Korean'],['pizza','Pizza'],['italian','Italian'],['japanese','Japanese'],['chinese','Chinese'],['thai','Thai'],['indian','Indian'],['vietnamese','Vietnamese'],['mexican','Mexican'],['french','French'],['mediterranean','Mediterranean'],['burger','Burgers'],['coffee','Cafés'],['vegetarian','Vegetarian']];
export const aliases={korean:['korean','korea','kbbq','korean bbq','한식','韩餐','韓國料理','韓国料理'],pizza:['pizza','pizzeria'],italian:['italian','italia','pasta','trattoria'],japanese:['japanese','sushi','ramen','izakaya','udon','yakitori','日本料理','寿司','ラーメン','うどん'],chinese:['chinese','dim sum','sichuan','cantonese','hot pot','hotpot','中餐','川菜','火锅','中国料理','廣東菜'],thai:['thai'],indian:['indian','tandoori'],vietnamese:['vietnamese','pho','phở','bánh mì','banh mi'],mexican:['mexican','taco'],french:['french','bistro'],mediterranean:['mediterranean','greek','lebanese','turkish','middle eastern'],burger:['burger','hamburger'],coffee:['coffee','cafe','café','咖啡','喫茶'],vegetarian:['vegetarian','vegan']};
export function distanceKm(a,b){const p=coordinate(a.lat,a.lng),q=coordinate(b.latitude??b.lat,b.longitude??b.lng);if(!p||!q)return Infinity;const rad=Math.PI/180;const h=Math.sin((q.lat-p.lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(q.lat*rad)*Math.sin((q.lng-p.lng)*rad/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));}
export function matchesCuisine(place,cuisine){if(!cuisine)return true;const words=(aliases[cuisine]||[cuisine]);const tag=(Array.isArray(place.cuisine)?place.cuisine.map(c=>typeof c==='string'?c:c?.name||'').join(' '):place.cuisine||'')+' '+(place.name||'')+' '+(place.kind||'');const normalized=tag.normalize('NFKC').toLowerCase().replace(/[_-]/g,' ');return words.some(w=>normalized.includes(w));}
export function ratingOptions(places){const scores=places.map(p=>p.rating).filter(n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=5);return {hasRatings:scores.length>0,thresholds:[3,4,4.5].filter(n=>scores.some(score=>score>=n))};}
export function rankPlaces(places,center,{cuisine='',rating='',sort='recommended'}={}){
 return filterPlaces(normalizePlaces(places),rating).filter(p=>matchesCuisine(p,cuisine)).map(p=>({...p,distance:distanceKm(center,p)})).sort((a,b)=>{
  if(sort==='distance')return a.distance-b.distance||a.name.localeCompare(b.name);
  const ratedA=a.rating!==null,ratedB=b.rating!==null;
  if(ratedA!==ratedB)return ratedA?-1:1;
  if(ratedA&&ratedB){const diff=b.rating-a.rating;if(diff)return diff;const reviews=(Number(b.num_reviews)||0)-(Number(a.num_reviews)||0);if(reviews)return reviews;}
  if(sort==='recommended'&&Boolean(a.landmark)!==Boolean(b.landmark))return a.landmark?-1:1;
  return a.distance-b.distance||a.name.localeCompare(b.name);
 });
}
export async function fetchGlobalPlaces(type,center,cuisine,signal,radius=10,city='',category=''){const params=new URLSearchParams({type,lat:center.lat,lng:center.lng,cuisine:cuisine||''});if(type==='attractions'){params.set('radius',String(radius));if(category)params.set('category',category);if(city&&city!=='Current location')params.set('city',city.split(',')[0]);}const res=await fetch('/api/discover?'+params,{signal});if(!res.ok)throw Error('Global discovery service unavailable.');const data=await res.json();if(!Array.isArray(data.places))throw Error('Invalid global discovery response.');return normalizePlaces(data.places);}
export const mapsSearchLink=(center,category,cuisine='')=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent((cuisine?cuisine+' restaurants':category==='attractions'?'tourist attractions':'restaurants')+' near '+center.lat+','+center.lng);

export function placePhotoCandidates(place){
 const images=place.photo?.images||{},seen=new Set();
 const photoUrl=p=>typeof p==='string'?p:p?.url;
 const nested=['large','original','medium','small','thumbnail'].map(size=>({url:photoUrl(images[size]),credit:null}));
 const direct=[place.photo,place.image,place.image_url,place.photo_url,place.imageUrl,place.photoUrl].map(p=>({url:photoUrl(p),credit:null}));
 const gallery=Array.isArray(place.photos)?place.photos.flatMap(p=>[...['large','original','medium','small','thumbnail'].map(size=>({url:photoUrl(p?.images?.[size]),credit:null})),{url:photoUrl(p),credit:null}]):[];
 return [...nested,...direct,...gallery,{url:place.guidePhoto?.url,credit:place.guidePhoto}].flatMap(candidate=>{const url=safeLink(candidate.url);if(!url||!url.startsWith('https://')||seen.has(url))return [];seen.add(url);return [{url,credit:candidate.credit}];});
}
// Only prioritize photos within the recommended list; explicit rating/distance and admission ordering stay intact.
export function prioritizePlacePhotos(rows,{sort='recommended',failed={}}={}){
 if(!['recommended','free'].includes(sort))return rows;
 const photo=p=>placePhotoCandidates(p).some(c=>!(failed[p.id]||[]).includes(c.url));
 const cost={free:0,unknown:1,paid:2};
 return [...rows].sort((a,b)=>(sort==='free'?(cost[a.admission]??1)-(cost[b.admission]??1):0)||Number(photo(b))-Number(photo(a)));
}

export function photoReadyPlaces(rows,failed={}){return rows.filter(p=>placePhotoCandidates(p).some(c=>!(failed[p.id]||[]).includes(c.url)));}

// A missing photograph never invalidates a real mapped location. Merge only close, same-name records or exact entity IDs.
export function dedupeNearbyPlaces(rows){const result=[];for(const p of normalizePlaces(rows)){const name=p.name.normalize('NFKC').toLowerCase().trim();const i=result.findIndex(q=>(p.wikidata&&q.wikidata===p.wikidata)||(q.name.normalize('NFKC').toLowerCase().trim()===name&&distanceKm({lat:q.latitude,lng:q.longitude},p)<=.06));if(i<0){result.push(p);continue;}const previous=result[i],best=placePhotoCandidates(p).length>placePhotoCandidates(previous).length?p:previous,other=best===p?previous:p;result[i]={...other,...best,rating:best.rating??other.rating,guidePhoto:best.guidePhoto||other.guidePhoto,photo:best.photo||other.photo};}return result;}

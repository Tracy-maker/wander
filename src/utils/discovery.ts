import type {MappedRainVisit} from './osmRainVisit.ts';
import type {AccommodationFacilityEvidence} from './accommodationFacilities';
import {coordinate,normalizePlaces,filterPlaces,safeLink} from './mapData.mjs';
export type MapPoint = {lat: number; lng: number};
export type PlacePhotoCredit = {url?: string; source?: string; author?: string; license?: string; licenseUrl?: string};
export interface MappedPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  rating: number | null;
  address?: string;
  kind?: string;
  accommodationFacilities?: AccommodationFacilityEvidence;
  summary?: string;
  description?: string;
  hours?: string;
  source?: string;
  web_url?: string;
  website?: string;
  officialWebsite?: string;
  guideUrl?: string;
  admission?: string;
  feeChecked?: string | null;
  rainVisit?: MappedRainVisit;
  deferredVisit?: MappedRainVisit;
  num_reviews?: string | number;
  cuisine?: (string | {name: string})[] | string;
  diet?: Partial<Record<FoodDiet,'yes'|'only'|'no'>>;
  historical?: boolean;
  wikidata?: string;
  landmark?: boolean;
  dissolved?: boolean; officialRecommendation?: boolean; curated?: boolean; guideListing?: boolean; recentViews?: number;
  guidePhoto?: PlacePhotoCredit;
  photo?: PhotoValue; image?: PhotoValue; image_url?: PhotoValue; photo_url?: PhotoValue; imageUrl?: PhotoValue; photoUrl?: PhotoValue; photos?: PhotoValue[];
}
export type RankedPlace = MappedPlace & {distance: number};
export type FailedPhotos = Record<string,string[]>;
type PhotoValue = string | {url?: string; images?: Record<string, {url?: string} | string>};
type CoordinateCandidate = {lat?: unknown; lng?: unknown; latitude?: unknown; longitude?: unknown};
export type FoodDiet='vegetarian'|'vegan'|'halal';
export const FOOD_DIETS:readonly FoodDiet[]=['vegetarian','vegan','halal'];
export const CUISINES: [string,string][]=[['','All cuisines'],['korean','Korean'],['pizza','Pizza'],['italian','Italian'],['japanese','Japanese'],['chinese','Chinese'],['thai','Thai'],['indian','Indian'],['vietnamese','Vietnamese'],['mexican','Mexican'],['french','French'],['mediterranean','Mediterranean'],['burger','Burgers'],['coffee','Cafés'],['vegetarian','Vegetarian'],['vegan','Vegan'],['halal','Halal']];
export const aliases: Record<string,string[]>={korean:['korean','korea','kbbq','korean bbq','한식','韩餐','韓國料理','韓国料理'],pizza:['pizza','pizzeria'],italian:['italian','italia','pasta','trattoria'],japanese:['japanese','sushi','ramen','izakaya','udon','yakitori','日本料理','寿司','ラーメン','うどん'],chinese:['chinese','dim sum','sichuan','cantonese','hot pot','hotpot','中餐','川菜','火锅','中国料理','廣東菜'],thai:['thai'],indian:['indian','tandoori'],vietnamese:['vietnamese','pho','phở','bánh mì','banh mi'],mexican:['mexican','taco'],french:['french','bistro'],mediterranean:['mediterranean','greek','lebanese','turkish','middle eastern'],burger:['burger','hamburger'],coffee:['coffee','cafe','café','咖啡','喫茶'],vegetarian:['vegetarian','vegan']};
export function distanceKm(a: MapPoint,b: CoordinateCandidate){const p=coordinate(a.lat,a.lng),q=coordinate(b.latitude??b.lat,b.longitude??b.lng);if(!p||!q)return Infinity;const rad=Math.PI/180;const h=Math.sin((q.lat-p.lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(q.lat*rad)*Math.sin((q.lng-p.lng)*rad/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));}
const cuisineTags=(place:Pick<MappedPlace,'cuisine'>)=>{
 const tags=Array.isArray(place.cuisine)?place.cuisine.map(c=>typeof c==='string'?c:c?.name||'').join(';'):typeof place.cuisine==='string'?place.cuisine:'';
 return tags.normalize('NFKC').toLowerCase().split(/[;,]/).map(tag=>tag.trim());
};
export function listedDiet(place:Pick<MappedPlace,'cuisine'|'diet'>,diet:FoodDiet){
 const evidence=place.diet?.[diet];
 if(evidence==='no')return false;
 if(evidence==='yes'||evidence==='only')return true;
 const tags=cuisineTags(place);
 // Dietary constraints are not ordinary cuisine/name matching. Do not infer
 // halal, vegan or vegetarian suitability from a restaurant name or culture.
 if(tags.includes(diet))return true;
 return diet==='vegetarian'&&place.diet?.vegan!=='no'&&(place.diet?.vegan==='yes'||place.diet?.vegan==='only'||tags.includes('vegan'));
}
export function matchesCuisine(place: Pick<MappedPlace,'cuisine'|'name'|'kind'|'diet'>,cuisine: string){
 if(!cuisine)return true;
 if(FOOD_DIETS.includes(cuisine as FoodDiet))return listedDiet(place,cuisine as FoodDiet);
 const words=(aliases[cuisine]||[cuisine]);const tag=cuisineTags(place).join(' ')+' '+(place.name||'')+' '+(place.kind||'');const normalized=tag.normalize('NFKC').toLowerCase().replace(/[_-]/g,' ');return words.some(w=>normalized.includes(w));
}
export function ratingOptions(places: MappedPlace[]){const scores=places.map(p=>p.rating).filter((n): n is number=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=5);return {hasRatings:scores.length>0,thresholds:[3,4,4.5].filter(n=>scores.some(score=>score>=n))};}
export function rankPlaces(places: unknown,center: MapPoint,{cuisine='',rating='',sort='recommended'}={}){
 return filterPlaces(normalizePlaces(places),rating).filter(p=>matchesCuisine(p,cuisine)).map(p=>({...p,distance:distanceKm(center,p)})).sort((a,b)=>{
  if(sort==='distance')return a.distance-b.distance||a.name.localeCompare(b.name);
  const ratedA=a.rating!==null,ratedB=b.rating!==null;
  if(ratedA!==ratedB)return ratedA?-1:1;
  if(ratedA&&ratedB){const diff=b.rating!-a.rating!;if(diff)return diff;const reviews=(Number(b.num_reviews)||0)-(Number(a.num_reviews)||0);if(reviews)return reviews;}
  if(sort==='recommended'&&Boolean(a.landmark)!==Boolean(b.landmark))return a.landmark?-1:1;
  return a.distance-b.distance||a.name.localeCompare(b.name);
 });
}
// Reuse a recently opened Explore/Attractions result before asking the
// discovery provider again. Never carry degraded results into a rain plan.
const recentAttractions=new Map<string,{keys:MapPoint;city:string;expires:number;places:MappedPlace[]}>();
const cityPart=(value:string)=>value.split(',')[0].normalize('NFKC').trim().toLowerCase();
export function recentAttractionPlaces(center:MapPoint,city:string){
 const now=Date.now();
 return [...recentAttractions.values()].filter(row=>now<row.expires&&row.city===cityPart(city)&&distanceKm(center,row.keys)<=2)
  .flatMap(row=>row.places);
}
export async function fetchGlobalPlaceFeed(type: string,center: MapPoint,cuisine: string,signal: AbortSignal,radius=10,city='',category='',options?:{rememberAttractions?:boolean}){
 const params=new URLSearchParams({type,lat:String(center.lat),lng:String(center.lng),cuisine:cuisine||''});
 if(type==='attractions'){params.set('radius',String(radius));if(category)params.set('category',category);if(city&&city!=='Current location')params.set('city',city.split(',')[0]);}
 const res=await fetch('/api/discover?'+params,{signal});
 if(!res.ok)throw Error('Global discovery service unavailable.');
 const data=await res.json();
 if(!Array.isArray(data.places))throw Error('Invalid global discovery response.');
 const result={places:normalizePlaces(data.places),stale:data.stale===true,...(typeof data.retrievedAt==='string'?{retrievedAt:data.retrievedAt}:{})};
 if(options?.rememberAttractions!==false&&type==='attractions'&&cityPart(city)&&!result.stale&&!signal.aborted&&result.places.length){
  const key=String(params);
  recentAttractions.delete(key);
  if(recentAttractions.size>=12)recentAttractions.delete(recentAttractions.keys().next().value!);
  recentAttractions.set(key,{keys:{...center},city:cityPart(city),expires:Date.now()+300_000,places:result.places.slice(0,60)});
 }
 return result;
}
export async function fetchGlobalPlaces(...args:Parameters<typeof fetchGlobalPlaceFeed>){
 const result=await fetchGlobalPlaceFeed(...args);
 if(result.stale)throw Error('Fresh discovery results unavailable.');
 return result.places;
}
export const mapsSearchLink=(center: MapPoint,category: string,cuisine='')=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent((cuisine?cuisine+' restaurants':category==='attractions'?'tourist attractions':'restaurants')+' near '+center.lat+','+center.lng);

// A credit line alone does not grant permission. Use explicit, supported reuse metadata.
const reusableGuideLicense=/^(?:CC BY(?:-SA)?(?:\s+\d+\.\d+)?(?:\s+(?:International|Unported))?|CC0(?:\s+1\.0)?|Public domain)$/i;
export function reusableGuidePhoto(photo: Pick<PlacePhotoCredit,'url'|'source'|'author'|'license'> | undefined): boolean {
 return Boolean(safeLink(photo?.url)?.startsWith('https://')&&safeLink(photo?.source)?.startsWith('https://')&&
  typeof photo?.author==='string'&&photo.author.trim()&&typeof photo.license==='string'&&reusableGuideLicense.test(photo.license.trim()));
}

export function placePhotoCandidates(place: MappedPlace){
 const images=(place.photo as {images?: Record<string,PhotoValue>} | undefined)?.images||{},seen=new Set();
 const photoUrl=(p: PhotoValue | undefined)=>typeof p==='string'?p:p?.url;
 const nested=['large','original','medium','small','thumbnail'].map(size=>({url:photoUrl(images[size]),credit:null}));
 const direct=[place.photo,place.image,place.image_url,place.photo_url,place.imageUrl,place.photoUrl].map(p=>({url:photoUrl(p),credit:null}));
 const gallery=Array.isArray(place.photos)?place.photos.flatMap(p=>[...['large','original','medium','small','thumbnail'].map(size=>({url:photoUrl((p as {images?: Record<string,PhotoValue>} | undefined)?.images?.[size]),credit:null})),{url:photoUrl((p as {images?: Record<string,PhotoValue>} | undefined)),credit:null}]):[];
 const rawCredit=place.guidePhoto;
 // Every linked credit field is externally supplied. A valid image and license
 // name do not make an optional license URL trustworthy.
 const licenseUrl=safeLink(rawCredit?.licenseUrl);
 const guide={url:rawCredit?.url,credit:rawCredit&&{
   url:safeLink(rawCredit.url)??undefined,source:safeLink(rawCredit.source)??undefined,
   author:rawCredit.author,license:rawCredit.license,...(licenseUrl?{licenseUrl}:{})
 }};

 const provider=[...nested,...direct,...gallery];
 return (reusableGuidePhoto(place.guidePhoto)?[guide,...provider]:provider).flatMap(candidate=>{const url=safeLink(candidate.url);if(!url||!url.startsWith('https://')||seen.has(url))return [];seen.add(url);return [{url,credit:candidate.credit}];});
}
// Only prioritize photos within the recommended list; explicit rating/distance and admission ordering stay intact.
export function prioritizePlacePhotos<T extends MappedPlace>(rows: T[],{sort='recommended',failed={}}: {sort?: string; failed?: FailedPhotos}={}){
 if(!['recommended','free'].includes(sort))return rows;
 const photo=(p: MappedPlace)=>placePhotoCandidates(p).some(c=>!(failed[p.id]||[]).includes(c.url));
 const cost: Record<string,number>={free:0,unknown:1,paid:2};
 return [...rows].sort((a,b)=>(sort==='free'?(cost[a.admission!]??1)-(cost[b.admission!]??1):0)||Number(photo(b))-Number(photo(a)));
}

export function photoReadyPlaces<T extends MappedPlace>(rows: T[],failed: FailedPhotos={}){return rows.filter(p=>placePhotoCandidates(p).some(c=>!(failed[p.id]||[]).includes(c.url)));}

// A missing photograph never invalidates a real mapped location. Merge only close, same-name records or exact entity IDs.
export function dedupeNearbyPlaces(rows: unknown){
 const result:MappedPlace[]=[];
 for(const p of normalizePlaces(rows)){
  const name=p.name.normalize('NFKC').toLowerCase().trim();
  const i=result.findIndex(q=>{
   const distance=distanceKm({lat:q.latitude,lng:q.longitude},p);
   return Boolean(p.wikidata&&q.wikidata===p.wikidata&&distance<=1)||
    !(p.wikidata&&q.wikidata&&p.wikidata!==q.wikidata)&&q.name.normalize('NFKC').toLowerCase().trim()===name&&distance<=.06;
  });
  if(i<0){result.push(p);continue;}
  const previous=result[i],best=placePhotoCandidates(p).length>placePhotoCandidates(previous).length?p:previous,other=best===p?previous:p;
  const diet=Object.fromEntries(FOOD_DIETS.flatMap(key=>{
   const a=best.diet?.[key],b=other.diet?.[key];
   const value=a==='no'||b==='no'?'no':a??b;
   return value?[[key,value]]:[];
  }));
  result[i]={...other,...best,rating:best.rating??other.rating,guidePhoto:best.guidePhoto||other.guidePhoto,photo:best.photo||other.photo,...(Object.keys(diet).length?{diet}:{})};
 }
 return result;
}

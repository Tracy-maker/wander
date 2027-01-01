// Itinerary photos are supplementary, licensed public-place evidence only.
// Never search by a free-form stop title or attach a merely nearby image.
import {distanceKm,reusableGuidePhoto,type PlacePhotoCredit} from './discovery.mjs';
import {coordinate,safeLink} from './mapData.mjs';
import {itineraryDisplayTitle} from './itineraryDisplayTitle.ts';
import type {EditableActivity} from './pipItinerary.mjs';
import type {GuidePlace} from './eventCities.mjs';

export type ItineraryPlacePhoto={url:string;source:string;author:string;license:string;licenseUrl?:string};
type PhotoPlace=Pick<GuidePlace,'id'|'name'|'latitude'|'longitude'|'guidePhoto'>;
const nameKey=(name:string)=>name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
const placeKey=(id:string)=>id.replace(/^attraction:/,'').replace(/^photon:([NWR]):(\d+)$/,(_,kind:string,n:string)=>({N:'node',W:'way',R:'relation'} as Record<string,string>)[kind]+'/'+n);

export function eligibleItineraryPhoto(stop:EditableActivity,city:{lat:number;lng:number}){
 const place=stop.place,point=coordinate(place?.latitude,place?.longitude);
 return !!place&&!!point&&!stop.eventListing&&!itineraryDisplayTitle(stop.title).needsReview&&!itineraryDisplayTitle(place.name).needsReview&&
  /\b(?:sightseeing|sight|attraction|explore|culture|museum|gallery|landmark|activity|park|visit|nature)\b/i.test(stop.category)&&distanceKm(city,place)<=25;
}
function licensedPhoto(value:PhotoPlace['guidePhoto']):ItineraryPlacePhoto|undefined{
 const photo=value as PlacePhotoCredit|undefined;
 if(!reusableGuidePhoto(photo))return;
 const url=safeLink(photo?.url),source=safeLink(photo?.source),licenseUrl=safeLink(photo?.licenseUrl);
 // Same host policy as the existing Wikimedia guide-photo provider. Do not
 // issue requests to arbitrary imported/external hosts from a private trip.
 if(!url||!source||!['upload.wikimedia.org','thumb.wikimedia.org'].includes(new URL(url).hostname)||new URL(source).hostname!=='commons.wikimedia.org')return;
 return {url,source,author:photo!.author!.trim(),license:photo!.license!.trim(),...(licenseUrl?.startsWith('https://')?{licenseUrl}:{})};
}
export function itineraryPhotoForStop(stop:EditableActivity,city:{lat:number;lng:number},rows:readonly PhotoPlace[]):ItineraryPlacePhoto|undefined{
 if(!eligibleItineraryPhoto(stop,city))return;
 const place=stop.place!,point=coordinate(place.latitude,place.longitude)!;
 const matches=rows.flatMap(row=>{
  if(!row||typeof row!=='object')return [];
  const p=coordinate(row.latitude,row.longitude);
  if(!p||typeof row.id!=='string'||typeof row.name!=='string'||itineraryDisplayTitle(row.name).needsReview||
     nameKey(row.name)!==nameKey(place.name)||distanceKm(city,row)>25)return [];
  const sameId=placeKey(row.id)===placeKey(place.id),distance=distanceKm(point,row);
  if(distance>.05&&(!sameId||distance>.2))return [];
  const photo=licensedPhoto(row.guidePhoto);
  return photo?[{sameId,photo}]:[];
 });
 const exact=matches.filter(m=>m.sameId),chosen=exact.length?exact:matches;
 // Ambiguous sources are omitted rather than silently choosing a photo.
 return chosen.length&&chosen.every(m=>m.photo.url===chosen[0].photo.url)?chosen[0].photo:undefined;
}

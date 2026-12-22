import {validDate} from './pipItinerary.mjs';

/** A date-only itinerary includes the entire last day at its destination. */
export function tripDatesPassed(lastDay:string,zone?:string,now=new Date()){
 if(!zone||!validDate(lastDay))return false;
 try{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const localDay=['year','month','day'].map(key=>parts.find(part=>part.type===key)?.value??'').join('-');
  return validDate(localDay)&&localDay>lastDay;
 }catch{return false;}
}

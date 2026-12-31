export const paces={relaxed:'Relaxed',balanced:'Balanced',full:'Full day'} as const;
export const foodPreferences={'':'Anything','seafood':'Seafood','local':'Local food','cafes':'Cafés & bakeries','vegetarian':'Vegetarian options','vegan':'Vegan options','skip':'Skip food suggestions'} as const;
export const sightPreferences={'':'Anything','outdoors':'Nature & outdoors','culture':'Museums & culture','landmarks':'Landmarks & architecture','family':'Family-friendly sights','skip':'Skip sight suggestions'} as const;
export type TripPace=keyof typeof paces;
type SightInterest=Exclude<keyof typeof sightPreferences,''|'skip'>;
export type TripPreferences={food:keyof typeof foodPreferences;sight:keyof typeof sightPreferences;pace?:TripPace;sightInterests?:SightInterest[];accessibility?:'step-free';visitExperience?:'first'|'returning'};
export const sightInterestValues=['outdoors','culture','landmarks','family'] as const;
export function validateTripPreferences(input:unknown):TripPreferences|undefined{
 if(!input||typeof input!=='object'||Array.isArray(input))return undefined;
 const p=input as Partial<TripPreferences>;
 if(typeof p.food!=='string'||!Object.hasOwn(foodPreferences,p.food)||typeof p.sight!=='string'||!Object.hasOwn(sightPreferences,p.sight))return undefined;
 if(p.pace!==undefined&&(typeof p.pace!=='string'||!Object.hasOwn(paces,p.pace)))return undefined;
 const sightInterests=Array.isArray(p.sightInterests)?[...new Set(p.sightInterests.filter(i=>sightInterestValues.includes(i)))]:[];
 const accessibility=p.accessibility==='step-free'?'step-free' as const:undefined;
 const visitExperience=p.visitExperience==='first'||p.visitExperience==='returning'?p.visitExperience:undefined;
 if(!p.food&&!p.sight&&!p.pace&&!sightInterests.length&&!accessibility&&!visitExperience)return undefined;
 return {food:p.food,sight:p.sight,...(p.pace&&Object.hasOwn(paces,p.pace)?{pace:p.pace}:{}),...(sightInterests.length>1&&p.sight!=='skip'?{sightInterests}:{}),...(accessibility?{accessibility}:{}),...(visitExperience?{visitExperience}:{})};
}

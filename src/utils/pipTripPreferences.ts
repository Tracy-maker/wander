export const paces={relaxed:'Relaxed',balanced:'Balanced',full:'Full day'} as const;
export const foodPreferences={'':'Anything','seafood':'Seafood','local':'Local food','cafes':'Cafés & bakeries','vegetarian':'Vegetarian options','skip':'Skip food suggestions'} as const;
export const sightPreferences={'':'Anything','outdoors':'Nature & outdoors','culture':'Museums & culture','landmarks':'Landmarks & architecture','family':'Family-friendly sights','skip':'Skip sight suggestions'} as const;
export type TripPace=keyof typeof paces;
export type TripPreferences={food:keyof typeof foodPreferences;sight:keyof typeof sightPreferences;pace?:TripPace};
export function validateTripPreferences(input:unknown):TripPreferences|undefined{
 if(!input||typeof input!=='object'||Array.isArray(input))return undefined;
 const p=input as Partial<TripPreferences>;
 if(typeof p.food!=='string'||!Object.hasOwn(foodPreferences,p.food)||typeof p.sight!=='string'||!Object.hasOwn(sightPreferences,p.sight))return undefined;
 if(p.pace!==undefined&&(typeof p.pace!=='string'||!Object.hasOwn(paces,p.pace)))return undefined;
 if(!p.food&&!p.sight&&!p.pace)return undefined;
 return {food:p.food,sight:p.sight,...(p.pace&&Object.hasOwn(paces,p.pace)?{pace:p.pace}:{})};
}

export type ExploreGroup = 'sights' | 'essentials' | 'stays' | 'transport' | 'food';
export const EXPLORE_GROUPS: [ExploreGroup, string][]=[['sights','Sightseeing'],['food','Food & Drink'],['stays','Stays'],['transport','Transport'],['essentials','Travel Essentials']];
export const EXPLORE_CATEGORIES: Record<Exclude<ExploreGroup,'food'>, [string, string][]>= {
 sights:[['','All sights'],['nature','Parks & nature'],['culture','Museums & galleries'],['landmarks','Landmarks & viewpoints'],['beaches','Beaches'],['family','Family outings']],
 essentials:[['groceries','Supermarkets'],['malls','Shopping centres'],['markets','Markets'],['toilets','Public toilets'],['pharmacies','Pharmacies'],['medical','Hospitals & clinics'],['police','Police stations'],['water','Drinking water'],['fuel','Petrol stations'],['parking','Public parking'],['laundry','Laundromats'],['cash','ATMs']],
 stays:[['lodging','Stays']],
 transport:[['transit','Public transport'],['rail','Train & metro stations'],['bus','Bus stations & stops'],['tram','Tram stops'],['ferry','Ferry terminals'],['carHire','Car hire'],['charging','EV charging']]
};
export const EXPLORE_LABELS=Object.fromEntries(Object.values(EXPLORE_CATEGORIES).flat());
export const isExploreCategory=(value: unknown): value is string=>typeof value==='string'&&value!==''&&Object.hasOwn(EXPLORE_LABELS,value);

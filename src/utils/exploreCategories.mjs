export const EXPLORE_GROUPS=[['sights','Sightseeing'],['essentials','Travel essentials']];
export const EXPLORE_CATEGORIES={
 sights:[['','All sights'],['nature','Parks & nature'],['culture','Museums & galleries'],['landmarks','Landmarks & viewpoints']],
 essentials:[['groceries','Supermarkets & convenience stores'],['toilets','Public toilets'],['pharmacies','Pharmacies'],['fuel','Petrol stations'],['parking','Public parking'],['laundry','Laundromats'],['cash','ATMs']]
};
export const EXPLORE_LABELS=Object.fromEntries(Object.values(EXPLORE_CATEGORIES).flat());
export const isExploreCategory=value=>typeof value==='string'&&value!==''&&Object.hasOwn(EXPLORE_LABELS,value);

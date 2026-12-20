export type HolidayKind = 'public' | 'observed' | 'part-day' | 'commemoration' | 'limited' | 'period' | 'collective-leave' | 'provisional-public' | 'rule-estimate';
export type HolidaySeed = [day: string, name: string, kind?: HolidayKind, detail?: string];
export type HolidayCity = {name: string; country: string; zone: string; holidaySubdivision?: string};
export type Holiday = {day: string; name: string; kind: HolidayKind; detail: string; scope: string; source: string};
export const cityKey = (city:HolidayCity)=>city.name.split(',')[0].trim().normalize('NFKC').toLowerCase();
export function holidayRows(year:string,rows:readonly HolidaySeed[],scope:string,source:string):Holiday[]{
 return rows.map(([date,name,kind='public',detail=''])=>({day:year+'-'+date,name,kind,detail:detail||'Local opening hours may differ.',scope,source}));
}

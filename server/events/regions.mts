/** Five travel catalogues; routing only, not a political or geographic assertion. */
export type EventRegion='asia'|'europe'|'africa'|'americas'|'oceania';
export type ProviderId='ticket-fairy'|'headliner'|'live-music-locator'|'joino'|'come-alone'|'ticketmaster'|'brisbane-council'|'jakarta-snapshot'|'thimphu-snapshot'|'kupang-snapshot'|'estonia-open'|'reviewed-local-agendas'|'france-tourism'|'taiwan-culture'|'municipal-open';
const countries:Record<EventRegion,string>={
 asia:'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
 europe:'AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA FO GG IM JE GI AX SJ',
 africa:'DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
 americas:'AI AG AR AW BS BB BZ BM BO BQ BR CA KY CL CO CR CU CW DM DO EC SV FK GF GL GD GP GT GY HT HN JM MQ MX MS NI PA PY PE PR BL KN LC MF PM VC SX SR TT TC US UY VE VG VI',
 oceania:'AU NZ AS CK FJ PF GU KI MH FM NR NC NU NF MP PW PG PN WS SB TK TO TV VU WF',
};
const routing=new Map(Object.entries(countries).flatMap(([region,codes])=>codes.split(' ').map(code=>[code,region as EventRegion] as const)));
export function eventRegion(country:string,zone=''):EventRegion|null{
 if(country)return routing.get(country.toUpperCase())||null;
 // Retain older Japan links that predate explicit country metadata.
 return zone==='Asia/Tokyo'?'asia':null;
}
const regionalFeeds:Record<EventRegion,readonly ProviderId[]>={
 asia:['joino','come-alone','jakarta-snapshot','thimphu-snapshot','kupang-snapshot','taiwan-culture'],
 europe:['estonia-open','france-tourism'],
 africa:['come-alone'],
 americas:[],
 oceania:['headliner','live-music-locator','brisbane-council'],
};
export function routeEventProviders(country:string,zone=''):readonly ProviderId[]{
 const region=eventRegion(country,zone);
 return ['ticket-fairy',...(region?regionalFeeds[region]:[]),'reviewed-local-agendas','municipal-open','ticketmaster'];
}

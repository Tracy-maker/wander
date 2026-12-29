// Curated traveller pages, separate from GTFS/provider URLs, API credentials and route coverage.
type Point = readonly [number, number];
export type TransportLocation = {name: string; point?: Point; country?: string; subdivision?: string};
type Entry = {authority: string; href: string; country: string; cities?: string[]; area?: [number,number,number,number]; subdivision?: string};
const directory: Entry[] = [
 {country:'JP',cities:['Tokyo','東京'],area:[35.45,35.9,139.2,140],authority:'GO TOKYO',href:'https://www.gotokyo.org/en/plan/getting-around/'},
 {country:'JP',cities:['Osaka','大阪','大阪市'],area:[34.44,34.88,135.24,135.71],authority:'Osaka Metro',href:'https://kensaku.osakametro.co.jp/route/en/web/dia/result'},
 {country:'AU',cities:['Perth'],area:[-32.85,-31.35,115.45,116.5],authority:'Transperth',href:'https://www.transperth.wa.gov.au/Journey-Planner/JourneyPlanner'},
 {country:'AU',cities:['Melbourne','Geelong','Ballarat','Bendigo'],subdivision:'AU-VIC',area:[-38.4,-36.5,143.45,145.65],authority:'Transport Victoria',href:'https://transport.vic.gov.au/journey'},
 {country:'AU',cities:['Sydney','Newcastle','Wollongong'],subdivision:'AU-NSW',area:[-34.65,-32.6,150.4,152.05],authority:'Transport for NSW',href:'https://transportnsw.info/trip'},
 {country:'AU',cities:['Brisbane','Gold Coast','Sunshine Coast'],area:[-28.25,-26.35,152.55,153.7],authority:'Translink',href:'https://jp.translink.com.au/plan-your-journey/journey-planner'},
 {country:'NZ',cities:['Auckland','Tāmaki Makaurau'],area:[-37.3,-36.35,174.34,175.3],authority:'Auckland Transport',href:'https://at.govt.nz/journeyplanner'},
 {country:'FI',cities:['Helsinki','Helsingfors'],area:[59.9,60.45,24.65,25.35],authority:'City of Helsinki',href:'https://www.hel.fi/en/urban-environment-and-traffic/getting-around-helsinki-tips-for-newcomers'},
 {country:'GB',cities:['London'],area:[51.25,51.73,-0.56,0.34],authority:'Transport for London',href:'https://tfl.gov.uk/plan-a-journey/'},
 {country:'US',cities:['New York','New York City'],area:[40.43,40.96,-74.28,-73.65],authority:'MTA',href:'https://www.mta.info/schedules'},
 {country:'ZA',cities:['Cape Town','Kaapstad'],area:[-34.4,-33.55,18.22,19.05],authority:'MyCiTi',href:'https://www.myciti.org.za/en/trip-planner/'},
 {country:'AR',cities:['Buenos Aires'],area:[-34.73,-34.51,-58.55,-58.32],authority:'Buenos Aires Ciudad',href:'https://turismo.buenosaires.gob.ar/en/article/getting-around'},
 {country:'PT',cities:['Porto','Oporto'],area:[40.98,41.32,-8.76,-8.42],authority:'STCP',href:'https://stcp.pt/pt/planear-viagem'},
 {country:'CA',cities:['Québec','Quebec','Québec City','Quebec City'],area:[46.69,47.01,-71.58,-71.03],authority:'Réseau de transport de la Capitale',href:'https://www.rtcquebec.ca/en/taking-the-bus'},
 {country:'UY',cities:['Montevideo'],area:[-34.97,-34.66,-56.43,-55.97],authority:'Intendencia de Montevideo',href:'https://montevideo.gub.uy/tipo/area-tematica/sistema-de-transporte-metropolitano/como-ir'},
 {country:'JP',authority:'Japan National Tourism Organization',href:'https://www.japan.travel/en/plan/getting-around/'},
 {country:'SG',cities:['Singapore','新加坡'],area:[1.14,1.51,103.56,104.07],authority:'Land Transport Authority',href:'https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/plan_your_journey.html'},
 {country:'SG',authority:'Land Transport Authority',href:'https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/plan_your_journey.html'},
 {country:'AU',cities:['Adelaide'],area:[-35.35,-34.55,138.35,138.90],authority:'Adelaide Metro',href:'https://www.adelaidemetro.com.au/plan-a-trip/plan-my-journey'},
 {country:'AU',cities:['Canberra'],subdivision:'AU-ACT',area:[-35.55,-35.10,148.95,149.30],authority:'Transport Canberra',href:'https://www.transport.act.gov.au/getting-around'},
 {country:'AU',cities:['Hobart','Launceston','Burnie'],area:[-43.15,-40.95,145.75,147.65],authority:'Metro Tasmania',href:'https://www.metrotas.com.au/travel-tips/howto/'},
 {country:'AU',cities:['Darwin','Palmerston'],area:[-12.78,-12.24,130.70,131.28],authority:'Northern Territory Government',href:'https://nt.gov.au/driving/public-transport-cycling/public-buses/online-journey-planner'},
 {country:'AU',cities:['Alice Springs','Mparntwe'],area:[-23.90,-23.60,133.75,134.03],authority:'Northern Territory Government',href:'https://nt.gov.au/driving/public-transport-cycling/public-buses/online-journey-planner'},
 {country:'NZ',cities:['Christchurch','Ōtautahi'],area:[-43.75,-43.25,172.30,172.99],authority:'Metro Christchurch',href:'https://go.metroinfo.co.nz/mtbp/en-gb/journey-planner'},
 {country:'NZ',cities:['Wellington','Te Whanganui-a-Tara'],area:[-41.45,-41.05,174.65,175.04],authority:'Metlink',href:'https://www.metlink.org.nz/'},
 {country:'AT',cities:['Vienna','Wien'],area:[48.05,48.36,16.15,16.62],authority:'Wiener Linien',href:'https://www.wienerlinien.at/web/wl-en/journey-planner'},
 {country:'MX',cities:['Mexico City','Ciudad de México','CDMX'],area:[19.20,19.65,-99.37,-98.95],authority:'Mexico City Government',href:'https://mexicocity.cdmx.gob.mx/e/getting-around/the-metro-system-map/'},
 {country:'NO',authority:'Entur',href:'https://entur.no/'},
];
const key=(value:string)=>value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const within=(point:Point,area:NonNullable<Entry['area']>)=>point[0]>=area[0]&&point[0]<=area[1]&&point[1]>=area[2]&&point[1]<=area[3];

export function officialTransport(location:TransportLocation) {
 const city=key(location.name.split(/[,，]/u)[0]);
 const country=location.country?.toUpperCase();
 const subdivision=location.subdivision?.toUpperCase();
 const cityEntry=directory.find(row=>row.cities?.some(alias=>key(alias)===city)
  &&(!country||country===row.country)
  && (location.point&&row.area?within(location.point,row.area):country===row.country));
 // Australian metropolitan authorities serve surrounding suburbs as well as the named city.
 // Only use a geographically bounded source when the country is explicitly Australia.
 const metro=country==='AU'&&location.point?directory.find(row=>row.country==='AU'&&row.area&&within(location.point!,row.area)):undefined;
 const regional=country&&subdivision?directory.find(row=>row.country===country&&row.subdivision===subdivision):undefined;
 const national=country?directory.find(row=>row.country===country&&!row.subdivision&&!row.cities):undefined;
 return cityEntry??metro??regional??national??null;
}

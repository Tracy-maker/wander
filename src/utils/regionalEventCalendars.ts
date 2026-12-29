// Browser-safe links only. Directories are not part of the Events provider feed.
import type {EventCity} from './eventCities.mjs';
export type AgendaLink={label:string;summary?:string;url:string};
export const singaporeAgendaSources:AgendaLink[]=[
 {label:'Visit Singapore events',summary:'Festivals, exhibitions and seasonal events',url:'https://www.visitsingapore.com/whats-happening/all-happenings/'},
 {label:'Catch.sg arts and culture',summary:'Performances, exhibitions and workshops',url:'https://www.catch.sg/'},
];
export const kualaLumpurAgendaSources:AgendaLink[]=[
 {label:'VisitKL official calendar',summary:'City Hall programmes and events',url:'https://visitkl.dbkl.gov.my/web/'},
 {label:'Warisan KL events',summary:'Heritage, exhibitions and local culture',url:'https://www.warisankl.my/events'},
];
const localAgendaCalendars:Record<string,{names:string[];link:AgendaLink}[]>={
 ID:[
  {names:['jakarta'],link:{label:'Enjoy Jakarta events',summary:'Jakarta Tourism’s local events directory',url:'https://enjoy.jakarta.go.id/events'}},
  {names:['denpasar','bali'],link:{label:'Bali Tourism events',summary:'Events around Bali, including Denpasar',url:'https://disparda.baliprov.go.id/events'}},
 ],
 TH:[{names:['bangkok'],link:{label:'Visit Bangkok events',summary:'Bangkok’s municipal visitor calendar',url:'https://visit.bangkok.go.th/'}}],
 VN:[{names:['hanoi','hà nội'],link:{label:'HanoiGo events',summary:'Hanoi’s official tourism calendar',url:'https://hanoigo.hanoi.gov.vn/en/event'}}],
 PH:[{names:['manila'],link:{label:'Intramuros events',summary:'Official events in Manila’s historic district',url:'https://intramuros.gov.ph/events/'}}],
 NZ:[
  {names:['auckland','tāmaki makaurau'],link:{label:'Discover Auckland events',summary:'Auckland’s official concerts, festivals and local calendar',url:'https://www.aucklandnz.com/events'}},
  {names:['wellington'],link:{label:'WellingtonNZ events',url:'https://www.wellingtonnz.com/visit/events'}},
  {names:['christchurch'],link:{label:'ChristchurchNZ events',url:'https://www.christchurchnz.com/visit/whats-on'}},
  {names:['queenstown'],link:{label:'Visit Queenstown events',url:'https://www.queenstownnz.co.nz/things-to-do/events/event-calendar/'}},
  {names:['dunedin'],link:{label:'Dunedin events',url:'https://www.dunedinnz.com/visit/dunedin-events'}},
  {names:['rotorua'],link:{label:'Rotorua Lakes Council events',url:'https://www.rotorualakescouncil.nz/community/whats-on-in-rotorua'}},
  {names:['hamilton'],link:{label:'Hamilton City Council events',url:'https://hamilton.govt.nz/your-city/city-events/happening-in-hamilton'}},
  {names:['tauranga'],link:{label:'Tauranga City Council events',url:'https://www.tauranga.govt.nz/news-and-events/events'}},
  {names:['nelson'],link:{label:'Nelson City Council events',url:'https://www.nelson.govt.nz/5community/1festivals-and-events/events'}},
  {names:['napier','napier city'],link:{label:'Hawke’s Bay events',url:'https://www.hawkesbaynz.com/events/whats-on'}},
  {names:['whangarei','whangārei'],link:{label:'Whangārei District Council events',url:'https://www.wdc.govt.nz/Events/Whats-On'}},
  {names:['new plymouth'],link:{label:'Taranaki events',url:'https://gotaranaki.nz/events'}},
  {names:['palmerston north'],link:{label:'Palmerston North City Council events',url:'https://www.pncc.govt.nz/News-Events/Events'}},
  {names:['gisborne'],link:{label:'Tairāwhiti Gisborne events',url:'https://tairawhitigisborne.co.nz/events'}},
 ],
 IN:[
  {names:['goa','panaji','panjim'],link:{label:'Goa Tourism events calendar',summary:'Goa Department of Tourism',url:'https://goatourism.gov.in/events-calendar/'}},
  {names:['bengaluru','bangalore'],link:{label:'Karnataka Tourism events',summary:'Official state calendar, including Bengaluru',url:'https://karnatakatourism.org/en/events/'}},
 ],
 AU:[
  {names:['gold coast'],link:{label:'Experience Gold Coast events',url:'https://experiencegoldcoast.com/events'}},
  {names:['melbourne','city of melbourne','naarm'],link:{label:'City of Melbourne events',url:'https://whatson.melbourne.vic.gov.au/things-to-do'}},
  {names:['sydney','city of sydney'],link:{label:'City of Sydney events',url:'https://whatson.cityofsydney.nsw.gov.au/events'}},
  {names:['brisbane','brisbane city','city of brisbane'],link:{label:'Brisbane City Council events',url:'https://www.brisbane.qld.gov.au/events-arts-and-culture/what-s-on-in-brisbane'}},
  {names:['adelaide','city of adelaide'],link:{label:'Experience Adelaide events',url:'https://www.experienceadelaide.com.au/visit/whats-on'}},
  {names:['hobart'],link:{label:'City of Hobart events',url:'https://www.hobartcity.com.au/Things-To-Do/Upcoming-events'}},
  {names:['canberra'],link:{label:'Visit Canberra events',url:'https://visitcanberra.com.au/events'}},
  {names:['darwin','darwin city','city of darwin'],link:{label:'Discover Darwin events',url:'https://discover.darwin.nt.gov.au/local-events'}},
  {names:['perth','city of perth'],link:{label:'Visit Perth events',url:'https://www.visitperth.com/events/'}},
 ],
 RU:[{names:['moscow','moskva','москва','莫斯科'],link:{label:'Moscow municipal venue calendar',url:'https://kdp.mos.ru/afisha'}},{names:['saint petersburg','st petersburg','st. petersburg','санкт-петербург','圣彼得堡'],link:{label:'Visit Petersburg events',url:'https://visit-petersburg.ru/en/event/'}}],
 GB:[{names:['london'],link:{label:'Visit London events',url:'https://www.visitlondon.com/things-to-do/whats-on'}}],
 DE:[{names:['berlin'],link:{label:'Visit Berlin events',url:'https://www.visitberlin.de/en/event-calendar-berlin'}}],
 IT:[{names:['rome','roma'],link:{label:'Official Rome events calendar',url:'https://turismoroma.it/it/romalive'}}],
 JP:[
  {names:['tokyo','東京','東京都'],link:{label:'Official Tokyo calendar',url:'https://www.gotokyo.org/en/calendar/index.html'}},
  {names:['osaka','大阪','大阪市'],link:{label:'Osaka Info events',url:'https://osaka-info.jp/event/'}},
 ],
 KR:[
  {names:['seoul'],link:{label:'Visit Seoul events',url:'https://english.visitseoul.net/events/'}},
  {names:['busan','pusan','부산','부산광역시','釜山'],link:{label:'City of Busan events',url:'https://www.busan.go.kr/eng/bsevents/'}},
 ],
 HK:[{names:['hong kong'],link:{label:'Discover Hong Kong events',url:'https://www.discoverhongkong.com/eng/events.html'}}],
 TW:[
  {names:['taipei'],link:{label:'Taipei Travel events',url:'https://www.travel.taipei/en/event-calendar/'}},
  {names:['hanbao','hanbao village','漢寶','漢寶村','汉宝','汉宝村','fangyuan','fangyuan township','芳苑','芳苑鄉','芳苑乡'],
   link:{label:'Fangyuan Township notices',summary:'Official township notices. Check the venue: some notices cover events elsewhere.',url:'https://www.chcg.gov.tw/TSO/fangyuan/00home/index01.aspx'}},
  {names:['changhua','changhua city','changhua county','彰化','彰化市','彰化縣','彰化县'],
   link:{label:'Changhua County tourism calendar',summary:'Official county-wide calendar. Check each listing for its town and venue.',url:'https://tourism.chcg.gov.tw/Calendarl.aspx?l=EN'}},
 ],
 CN:[
  {names:['beijing'],link:{label:'Beijing official events',url:'https://english.beijing.gov.cn/whatson/events/'}},
  {names:['shanghai'],link:{label:'Shanghai official events',url:'https://english.shanghai.gov.cn/en-EventsCalendar/'}},
  {names:['dalian','大连','大连市'],link:{label:'Liaoning Culture and Tourism official updates',summary:'Regional cultural and tourism notices in Chinese; search Dalian and verify dates.',url:'https://whly.ln.gov.cn/'}},
  {names:['shenzhen','深圳','深圳市'],link:{label:'Shenzhen Government events',url:'https://www.sz.gov.cn/en_szgov/aboutsz/whatson/'}},
 ],
 AE:[{names:['dubai'],link:{label:'Visit Dubai events',url:'https://www.visitdubai.com/festivals-and-events/dubai-events-calendar'}}],
 QA:[{names:['doha'],link:{label:'Visit Qatar events',url:'https://visitqatar.com/intl-en/events-calendar'}}],
 ZA:[
  {names:['cape town'],link:{label:'Cape Town Tourism events',url:'https://www.capetown.travel/events/'}},
  {names:['johannesburg'],link:{label:'Joburg Theatre events',summary:'Listings from the local theatre, not the whole city',url:'https://www.joburgtheatre.com/'}},
 ],
 KE:[{names:['nairobi'],link:{label:'Alliance Française Nairobi events',summary:'Listings from this local cultural venue',url:'https://afkenya.org/alliance-francaise-nairobi-events/'}}],
 TZ:[{names:['dar es salaam'],link:{label:'National Museum of Tanzania events (organizer only)',summary:'Museum programmes; check each venue, including other cities',url:'https://www.nmt.go.tz/events'}}],
 EG:[{names:['cairo'],link:{label:'Cairo Opera House calendar',summary:'Listings from Cairo Opera House',url:'https://www.cairoopera.org/en/calendar'}}],
 MA:[{names:['marrakech','marrakesh'],link:{label:'Visit Marrakech events',summary:'Marrakech and regional calendar',url:'https://www.visitmarrakech.com/en/events'}}],
 NG:[{names:['lagos'],link:{label:'Terra Kulture events',summary:'Listings from this Lagos venue',url:'https://tickets.terrakulture.com/tickets/events/'}}],
 US:[
  {names:['new york','new york city'],link:{label:'New York City Parks events',summary:'Official parks events',url:'https://www.nycgovparks.org/events'}},
  {names:['los angeles'],link:{label:'Discover Los Angeles events',url:'https://www.discoverlosangeles.com/events'}},
 ],
 FI:[{names:['helsinki','helsingfors'],link:{label:'City of Helsinki events',url:'https://www.hel.fi/en/culture-and-leisure/events-and-hobbies'}}],
 PE:[{names:['lima'],link:{label:'Peru National Library events (organizer only)',summary:'Library programmes, not the whole city; check each venue',url:'https://eventos.bnp.gob.pe/externo/inicio'}}],
 CA:[
  {names:['toronto'],link:{label:'City of Toronto events',url:'https://www.toronto.ca/explore-enjoy/festivals-events/'}},
  {names:['montréal','montreal'],link:{label:'City of Montréal events',url:'https://montreal.ca/en/events'}},
 ],
 BR:[{names:['são paulo','sao paulo'],link:{label:'São Paulo Tourism events resources',url:'https://prefeitura.sp.gov.br/web/turismo/home'}}],
 MX:[{names:['mexico city','ciudad de méxico','ciudad de mexico'],link:{label:'Mexico City culture calendar',url:'https://www.data.cultura.cdmx.gob.mx/'}}],
 CO:[{names:['bogotá','bogota'],link:{label:'Bogotá cultural calendar',url:'https://bogota.gov.co/que-hacer/agenda-cultural'}}],
 AR:[{names:['buenos aires'],link:{label:'Buenos Aires events',url:'https://turismo.buenosaires.gob.ar/es/eventos'}}],
 CL:[{names:['santiago'],link:{label:'Santiago Turismo events',url:'https://www.santiagoturismo.cl/es/agenda/'}}],

 ES:[
  {names:['malaga','málaga','sevilla','seville','granada','cordoba','córdoba','cadiz','cádiz','huelva','jaen','jaén','almeria','almería'],link:{label:'Andalusia official events',summary:'Regional tourism calendar; check the venue for the exact city',url:'https://www.andalucia.org/eventos/'}},
  {names:['madrid'],link:{label:'Madrid Tourism events',url:'https://www.madridcitytourism.com/agenda-de-eventos'}},
  {names:['polán','polan'],link:{label:'Polán municipal agenda',summary:'Official local notices; event dates are not imported automatically',url:'https://aytopolan.es/ayuntamiento/agenda-municipal'}},
  {names:['toledo'],link:{label:'Toledo city agenda',summary:'Official events in Toledo city',url:'https://www.toledo.es/agenda/'}},
 ],
 FR:[{names:['paris'],link:{label:'City of Paris events',url:'https://www.paris.fr/quefaire'}}],
 NC:[{names:['noumea','nouméa'],link:{label:'Nouméa city calendar',url:'https://www.noumea.nc/noumea-dynamique/webzine/agenda'}}],
 PG:[{names:['port moresby'],link:{label:'Port Moresby city events',url:'https://www.ncdc.gov.pg/events/'}}],
};
const regionalDirectories:Record<string,AgendaLink>={
 ES:{label:'Spain’s official events calendar',summary:'National tourist calendar; filter by destination and dates',url:'https://www.spain.info/en/calendar/'},
 JP:{label:'Japan National Tourism Organization festivals and events',summary:'Official Japan-wide visitor guide',url:'https://www.japan.travel/en/see-and-do/festivals-and-events/'},
 EE:{label:'Visit Estonia events',summary:'National visitor event directory; selected open-data events may appear in Agenda',url:'https://visitestonia.com/en/events'},
 BT:{label:'Bhutan Tourism festival calendar',summary:'Official festival dates and updates throughout Bhutan',url:'https://bhutan.travel/travel-trade'},
 RU:{label:'Discover Russia regional calendar',summary:'Search the tourism calendar by region and dates',url:'https://discoverrussia.travel/things-to-do/events'},
 IN:{label:'Incredible India festivals and events',summary:'Official India-wide calendar with state and month filters',url:'https://www.incredibleindia.gov.in/en/festivals-and-events'},
 NP:{label:'Nepal Tourism Board festivals (nationwide)',summary:'Country-wide events; check the city and dates',url:'https://ntb.gov.np/en/event-search'},
 NZ:{label:'New Zealand events by region',summary:'Tourism New Zealand’s regional directory',url:'https://www.newzealand.com/nz/feature/events-by-region/'},
 FJ:{label:'Tourism Fiji events',summary:'Official Fiji-wide calendar',url:'https://www.fiji.travel/fiji-guide/events'},
 VU:{label:'Vanuatu Tourism events',summary:'Official Vanuatu-wide calendar',url:'https://www.vanuatu.travel/en/things-to-do/events'},
 WS:{label:'Samoa Tourism events',summary:'Official Samoa-wide calendar',url:'https://www.samoa.travel/whats-on/events-calendar'},
 TO:{label:'Tonga Tourism events',summary:'Official Tonga-wide calendar',url:'https://www.tongatourism.travel/plan/calendar-events'},
 SB:{label:'Tourism Solomons events',summary:'Official Solomon Islands calendar',url:'https://www.visitsolomons.com.sb/things-to-do/events/'},
 CK:{label:'Cook Islands Tourism events',summary:'Official Cook Islands calendar',url:'https://cookislands.travel/experiences/events'},
 BN:{label:'Brunei Tourism events',summary:'Official Brunei-wide calendar',url:'https://www.bruneitourism.com/events/'},
};
export function linkedLocalCalendar(city:Pick<EventCity,'name'|'country'>){
 const name=city.name.split(/[,，]/u)[0].normalize('NFKC').trim().toLowerCase();
 return localAgendaCalendars[city.country]?.find(option=>option.names.includes(name))?.link||regionalDirectories[city.country];
}

export const brisbaneCouncilCredit={
 name:'Brisbane City Council',
 source:'https://data.brisbane.qld.gov.au/explore/dataset/brisbane-city-council-events/',
 license:'https://creativecommons.org/licenses/by/4.0/',
};


type EventCredit={name:string;source:string;license?:string;licenseLabel?:string;useListingLink?:boolean};
export const agendaEventCredits:readonly EventCredit[]=[
 {name:"NYC Parks (open-data snapshot)",source:"https://data.cityofnewyork.us/d/w3wp-dpdi",license:"https://www.nyc.gov/opendata/get-started/FAQs",licenseLabel:"NYC Open Data terms"},
 {name:'Madrid City Council (open-data snapshot)',source:'https://datos.madrid.es/dataset/300107-0-agenda-actividades-eventos',license:'https://datos.madrid.es/pages/condiciones-generales-ayuntamiento-de-madrid',licenseLabel:'City reuse terms'},
 {name:'Visit Estonia (open-data snapshot)',source:'https://andmed.eesti.ee/datasets/turismitoodete-ja-teenuste-andmed-puhkaeestis.ee-ja-visitestonia.com-eesti-riiklikus-turismiinfosusteemis',license:'https://creativecommons.org/licenses/by/4.0/' },
 brisbaneCouncilCredit,
 {name:'Jakarta official calendar (curated snapshot)',source:'https://www.jakarta.go.id/natal/kegiatan/'},
 {name:'Bhutan Broadcasting Service (curated snapshot)',source:'https://www.bbs.bt/249484/' },
 {name:'East Nusa Tenggara government (curated snapshot)',source:'https://nttprov.go.id/',useListingLink:true },
 {name:'Come Alone / Meet & Mint',source:'https://comealone.app/',license:'https://creativecommons.org/licenses/by/4.0/',useListingLink:true},
];

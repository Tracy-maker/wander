import {spainBoeRows} from './spainBoeRows.ts';
import {cityKey,holidayRows} from './types.ts';
import type {HolidayCity,HolidaySeed} from './types.ts';

type Year=keyof typeof spainBoeRows;
const SOURCES={
 '2026':'https://www.boe.es/buscar/doc.php?id=BOE-A-2025-21667',
 '2027':'https://www.boe.es/buscar/doc.php?id=BOE-A-2026-21254',
} as const;
const regions={
 AN:['Andalusia','Andalucía'],AR:['Aragon','Aragón'],AS:['Asturias','Principality of Asturias','Principado de Asturias'],
 IB:['Balearic Islands','Illes Balears','Islas Baleares'],CN:['Canary Islands','Canarias','Islas Canarias'],
 CB:['Cantabria'],CM:['Castilla-La Mancha','Castille-La Mancha','Castile-La Mancha','Castilla La Mancha','Castile La Mancha'],
 CL:['Castile and León','Castilla y León','Castille and Leon'],CT:['Catalonia','Cataluña','Catalunya'],
 EX:['Extremadura'],GA:['Galicia'],MD:['Community of Madrid','Comunidad de Madrid','Madrid','Com. de Madrid'],
 MC:['Region of Murcia','Región de Murcia','Murcia'],NC:['Navarre','Navarra','Comunidad Foral de Navarra'],
 PV:['Basque Country','País Vasco','Euskadi'],RI:['La Rioja','Rioja'],
 VC:['Valencian Community','Comunitat Valenciana','Comunidad Valenciana','Valencia Community'],
 CE:['Ceuta','Ciudad Autónoma de Ceuta'],ML:['Melilla','Ciudad Autónoma de Melilla'],
} as const;
type Region=keyof typeof regions;
const norm=(s:string)=>s.normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const regionIds=new Map(Object.entries(regions).flatMap(([id,names])=>names.map(n=>[norm(n),id as Region] as const)));
const islands={
 'el hierro':['Our Lady of the Kings','09-24','09-24'],
 'fuerteventura':['Our Lady of La Peña','09-18','09-17'],
 'gran canaria':['Our Lady of El Pino','09-08','09-08'],
 'la gomera':['Our Lady of Guadalupe','10-05','10-04'],
 'la palma':['Our Lady of the Snows','08-05','08-05'],
 'lanzarote':['Our Lady of the Volcanoes','09-15','09-15'],
 'la graciosa':['Our Lady of the Volcanoes','09-15','09-15'],
 'tenerife':['Our Lady of Candelaria','02-02','02-02'],
} as const;
export function spanishHolidays(city:HolidayCity,value:string){
 if(!Object.hasOwn(spainBoeRows,value))return [];
 const year=value as Year;
 const parts=city.name.split(',').map(norm);
 const first=cityKey(city);
 const area=parts.slice(1);
 const island=parts.find(p=>Object.hasOwn(islands,p)) as keyof typeof islands|undefined;
 const aran=parts.some(p=>['aran','val d aran','valle de aran'].includes(p));
 const code=city.holidaySubdivision?.match(/^ES-([A-Z]{2})$/)?.[1];
 const explicit=code&&Object.hasOwn(regions,code)?code as Region:undefined;
 const region=explicit??area.map(p=>regionIds.get(p)).find(Boolean)??(first==='madrid'?'MD':first==='ceuta'?'CE':first==='melilla'?'ML':island?'CN':aran?'CT':undefined);
 const nationwide:HolidaySeed[]=[], regional:HolidaySeed[]=[];
 for(const [day,label,scopes] of spainBoeRows[year]){
  const entry:HolidaySeed=[day,label,/(?:observed|substitute)\)$/.test(label)?'observed':'public',
   scopes==='*'?'Applies throughout Spain. Municipal holidays may differ.':'Published for this autonomous community. Municipal and district holidays may differ.'];
  if(scopes==='*')nationwide.push(entry);
  else if(region&&scopes.split(' ').includes(region)&&!(region==='CT'&&aran&&day===(year==='2026'?'12-26':'03-29')))regional.push(entry);
 }
 if(region==='CT'&&aran)regional.push(['06-17','Aran Day','limited','Aran only; published substitution in the BOE notes.']);
 if(region==='CN'&&island){
  const [label,day26,day27]=islands[island];
  regional.push([year==='2026'?day26:day27,label,'limited','Applies to this island only; published in the BOE notes.']);
 }
 return [...holidayRows(year,nationwide,'Spain',SOURCES[year]),
  ...(region?holidayRows(year,regional,regions[region][0]+', Spain',SOURCES[year]):[])];
}

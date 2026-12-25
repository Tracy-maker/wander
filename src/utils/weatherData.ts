type MaybeNumber = number | null;
type ForecastCurrent = {time?: string; temperature: number; feelsLike?: MaybeNumber; humidity?: MaybeNumber; wind?: MaybeNumber; code?: MaybeNumber; isDay?: boolean};
type ForecastDay = {date?: string; high?: MaybeNumber; low?: MaybeNumber; rain?: MaybeNumber; code?: MaybeNumber; uv?: MaybeNumber; sunrise?: string | null; sunset?: string | null};
export type ForecastHour = {time: string; code: MaybeNumber; rain: MaybeNumber; temperature: MaybeNumber; feelsLike: MaybeNumber; gust: MaybeNumber};
export type WeatherForecast = {timezone?: string; current?: ForecastCurrent; days?: ForecastDay[]; hours?: ForecastHour[]};
type ProviderWeather = {
 timezone?: string;
 current_units?:Record<string,unknown>;
 daily_units?:Record<string,unknown>;
 current?: {time?: string; temperature_2m?: number; apparent_temperature?: unknown; relative_humidity_2m?: unknown; wind_speed_10m?: unknown; weather_code?: unknown; is_day?: number};
 hourly?: {time?: unknown[]; weather_code?: unknown[]; precipitation_probability?: unknown[]; temperature_2m?: unknown[]; apparent_temperature?: unknown[]; wind_gusts_10m?: unknown[]};
 hourly_units?:Record<string,unknown>;
 daily?: {time?: unknown[]; temperature_2m_max?: unknown[]; temperature_2m_min?: unknown[]; precipitation_probability_max?: unknown[]; weather_code?: unknown[]; uv_index_max?: unknown[]; sunrise?: string[]; sunset?: string[]};
};
export function describeWeather(code: MaybeNumber | undefined){
 if(code===0)return {label:'Clear sky',icon:'☀'};
 if([1,2,3].includes(code!))return {label:code===3?'Overcast':'Partly cloudy',icon:'⛅'};
 if([45,48].includes(code!))return {label:'Fog',icon:'≋'};
 if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code!))return {label:'Rain or showers',icon:'☔'};
 if([71,73,75,77,85,86].includes(code!))return {label:'Snow',icon:'❄'};
 if([95,96,99].includes(code!))return {label:'Thunderstorm',icon:'ϟ'};
 return {label:'Weather unavailable',icon:'—'};
}
const finite=(v: unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const bounded=(v:unknown,min:number,max=Infinity)=>{const n=finite(v);return n!==null&&n>=min&&n<=max?n:null;};
const celsius=(v:unknown)=>bounded(v,-150,100);
const percent=(v:unknown)=>bounded(v,0,100);
const nonnegative=(v:unknown)=>bounded(v,0);
const codes=new Set([0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99]);
const weatherCode=(v:unknown)=>typeof v==='number'&&codes.has(v)?v:null;
const unitValue=(value:unknown,unit:unknown,expected:string,parse:(v:unknown)=>MaybeNumber)=>
 unit===undefined||unit===expected?parse(value):null;
const isForecastDate=(date: unknown): date is string=>
 typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
export const isForecastClock=(time:unknown):time is string=>
 typeof time==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)&&isForecastDate(time.slice(0,10));
// A provider's local observation time must not be presented as current merely
// because the request succeeded. Share this guard with trip decisions and UI.
export function freshWeatherClock(weather:WeatherForecast,receivedAt=new Date(),expectedZone?:string|null){
 const current=weather.current?.time;
 if(!weather.timezone||!isForecastClock(current)||!Number.isFinite(receivedAt.getTime()))return undefined;
 try{
  const clock=new Intl.DateTimeFormat('en-CA',{timeZone:expectedZone||weather.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const providerZone=new Intl.DateTimeFormat('en',{timeZone:weather.timezone}).resolvedOptions().timeZone;
  if(clock.resolvedOptions().timeZone!==providerZone)return undefined;
  const parts=clock.formatToParts(receivedAt),part=(name:string)=>parts.find(p=>p.type===name)?.value??'';
  const localDate=part('year')+'-'+part('month')+'-'+part('day'),localNow=localDate+'T'+part('hour')+':'+part('minute');
  const age=Date.parse(localNow+'Z')-Date.parse(current+'Z');
  if(!Number.isFinite(age)||age>120*60_000||age< -15*60_000)return undefined;
  return {localDate,age};
 }catch{return undefined;}
}
export function freshWeatherDay(weather:WeatherForecast,date:string,receivedAt=new Date(),expectedZone?:string|null){
 const clock=freshWeatherClock(weather,receivedAt,expectedZone);
 if(!clock||!isForecastDate(date)||date<clock.localDate)return undefined;
 const horizon=new Date(clock.localDate+'T00:00:00Z');
 horizon.setUTCDate(horizon.getUTCDate()+6);
 if(date>horizon.toISOString().slice(0,10))return undefined;
 const days=weather.days?.filter(day=>day.date===date)??[];
 return days.length===1?days[0]:undefined;
}
export function normalizeWeather(raw: unknown){
 const data=raw as ProviderWeather | null | undefined;
 const c=data?.current,d=data?.daily,cu=data?.current_units,du=data?.daily_units;
 const temperature=unitValue(c?.temperature_2m,cu?.temperature_2m,'°C',celsius);
 if(!c||temperature===null)throw Error('Weather provider returned an incomplete forecast.');
 const dates=Array.isArray(d?.time)?d.time:[];
 const seen=new Set<string>();
 const days=dates.flatMap((date,i)=>{
  if(!isForecastDate(date)||seen.has(date))return [];
  seen.add(date);
  const high=unitValue(d?.temperature_2m_max?.[i],du?.temperature_2m_max,'°C',celsius);
  const low=unitValue(d?.temperature_2m_min?.[i],du?.temperature_2m_min,'°C',celsius);
  const inconsistent=high!==null&&low!==null&&high<low;
  const solar=(value:unknown)=>isForecastClock(value)&&value.startsWith(date+'T')?value:null;
  return [{date,high:inconsistent?null:high,low:inconsistent?null:low,
   rain:unitValue(d?.precipitation_probability_max?.[i],du?.precipitation_probability_max,'%',percent),
   code:weatherCode(d?.weather_code?.[i]),uv:nonnegative(d?.uv_index_max?.[i]),
   sunrise:solar(d?.sunrise?.[i]),sunset:solar(d?.sunset?.[i])}];
 }).sort((a,b)=>a.date.localeCompare(b.date));
 const h=data?.hourly,units=data?.hourly_units;
 const metric=(values:unknown[]|undefined,i:number,unit:unknown,expected:string,parse:(value:unknown)=>MaybeNumber)=>
  unitValue(Array.isArray(values)?values[i]:null,unit,expected,parse);
 const hours=(Array.isArray(h?.time)?h.time:[]).slice(0,200).flatMap((time,i)=>isForecastClock(time)?[{
  time,code:weatherCode(h?.weather_code?.[i]),rain:metric(h?.precipitation_probability,i,units?.precipitation_probability,'%',percent),
  temperature:metric(h?.temperature_2m,i,units?.temperature_2m,'°C',celsius),
  feelsLike:metric(h?.apparent_temperature,i,units?.apparent_temperature,'°C',celsius),
  gust:metric(h?.wind_gusts_10m,i,units?.wind_gusts_10m,'km/h',nonnegative),
 }]:[]).sort((a,b)=>a.time.localeCompare(b.time));
 const time=isForecastClock(c.time)?c.time:undefined;
 let timezone='';
 if(typeof data?.timezone==='string'&&data.timezone){
  try{new Intl.DateTimeFormat('en',{timeZone:data.timezone});timezone=data.timezone;}catch{/* Unknown rather than invent UTC. */}
 }
 return {timezone,current:{time,temperature,feelsLike:unitValue(c.apparent_temperature,cu?.apparent_temperature,'°C',celsius),humidity:unitValue(c.relative_humidity_2m,cu?.relative_humidity_2m,'%',percent),wind:unitValue(c.wind_speed_10m,cu?.wind_speed_10m,'km/h',nonnegative),code:weatherCode(c.weather_code),isDay:c.is_day===1?true:c.is_day===0?false:undefined},days,...(hours.length?{hours}:{}),discardedDays:dates.length-days.length};
}
export function travelAdvice(weather: WeatherForecast | null | undefined, varietySeed?: number){
 if(!weather?.current)return [];
 const c=weather.current,today=c.time?.slice(0,10);
 const d=(isForecastDate(today)?weather.days?.find(day=>day.date===today):weather.days?.[0])||{},t=c.feelsLike??c.temperature,lo=d.low??t,hi=d.high??t,r=d.rain,uv=d.uv,wind=c.wind,h=c.humidity;
 const rainCodes=[51,53,55,56,57,61,63,65,66,67,80,81,82],snow=[71,73,75,77,85,86],storm=[95,96,99];
 const has=(codes: number[])=>codes.includes(c.code!)||codes.includes(d.code!),wet=has(rainCodes)||r!>=40,icy=has([56,57,66,67])||has(snow),thunder=has(storm);
 const day=Number(String(c.time||'').slice(8,10))||0;
 let variant=0;
 const pick=(options: string[])=>options[(varietySeed===undefined?day:Math.abs(Math.trunc(varietySeed)+variant++*7919))%options.length];
 const bands: [number,string[]][]=[
 [-10,['Bundle up in thermal layers, an insulated windproof coat, gloves and warm boots.','Make warmth your priority: thermals, a heavy coat, a hat and insulated footwear.']],
 [0,['A down or insulated coat, warm knitwear, gloves and thick socks will feel lovely.','Try thermals under a jumper and a winter coat; keep your hands and ears warm.']],
 [5,['A warm coat over a jumper, long trousers and closed shoes should help.','Bring a cosy knit and a proper coat, especially if you will be standing outside.']],
 [10,['A wool coat or insulated jacket with a jumper and long trousers is a good combination.','A cosy sweater, a warm jacket and comfortable boots are worth packing.']],
 [15,['A light coat or windbreaker over a knit, with long trousers, is a comfortable choice.','Try a long-sleeved top and a cardigan under a light jacket.']],
 [20,['A long-sleeved top or T-shirt with a removable cardigan should work nicely.','A light jacket, comfortable trousers and walking shoes are a good starting point.']],
 [25,['A breathable T-shirt and light trousers or skirt sound comfortable today.','Keep it simple with a light top and comfortable shoes; pack a thin layer if needed.']],
 [30,['A loose cotton or linen top, shorts or light trousers will help you stay comfortable.','Choose airy clothes and a comfortable pair of shoes for exploring.']],
 [35,['Loose, lightweight clothing and a sun hat are useful; take breaks in cooler places.','Choose breathable fabrics and avoid heavy layers. Make room for water in your bag.']],
 [Infinity,['Dress in light, loose clothing and prioritise cool indoor spaces during the hottest hours.','Keep your outfit airy and your plans flexible; extreme heat deserves extra care.']]
 ];
 let clothing=pick(bands.find(([limit])=>t<limit)?.[1]||bands[9][1]);
 const now=Number.isFinite(c.temperature)?Math.round(c.temperature):null,apparent=Number.isFinite(t)?Math.round(t):null;
 if(now!==null&&apparent!==null&&Math.abs(now-apparent)>=3)clothing=(apparent<now?pick(['It is '+now+'°C but feels closer to '+apparent+'°C, so dress for the cooler air. ','It might look mild, but it feels like '+apparent+'°C outside ('+now+'°C on the forecast). ']):'It is '+now+'°C but feels closer to '+apparent+'°C, so dress for that extra warmth. ')+clothing;
 if(thunder)clothing+=' For any essential outdoor travel, choose a waterproof layer, and seek shelter if thunder starts.';
 else if(icy)clothing+=' Choose waterproof boots with good grip and warm socks.';
 else if(wet&&wind!>=25)clothing+=' A waterproof hood is more useful than an umbrella in this wind.';
 else if(wet)clothing+=' Choose a rain-resistant outer layer and shoes that can handle puddles.';
 if(Number.isFinite(lo)&&Number.isFinite(hi)&&hi-lo>=8&&lo<18&&hi>=23)clothing+=' Start with a warmer layer for the cool hours; a breathable top underneath will work when the day warms up.';
 if(h!>=75&&t>=24)clothing+=' It may feel sticky, so quick-drying fabrics and a spare top could be useful.';
 if(wind!>=25&&t<20)clothing+=' A windproof outer layer may be more comfortable than an extra bulky jumper.';
 if(hi-lo>=8)clothing+=' The forecast spans '+Math.round(lo)+'–'+Math.round(hi)+'°C; bring a layer you can take off and put back on.';
 else if(lo<10&&t>=10)clothing+=' Keep a warm layer for the cooler hours.';
 const rain=thunder?'Thunderstorms are possible. Choose sheltered indoor plans and check official warnings; an umbrella is not lightning protection.':icy?'Snow or freezing precipitation is possible. Choose warm waterproof shoes with good grip, and check for slippery paths.':wet?(wind!>=35?'Rain and strong wind are possible. A waterproof hood and grippy shoes are more practical than an umbrella.':pick(['A compact umbrella, water-resistant shoes and a waterproof pouch for your phone could save the day.','Bring a light raincoat and shoes that can handle puddles; a dry pair of socks is a nice backup.'])):r==null?'Rain probability is unavailable; check the forecast before heading out.':r>=20?'A small umbrella may be worth the space if you plan to walk for hours.':pick(['Rain risk looks low. Enjoy a lighter bag if you are heading out briefly.','Looks like a dry day. You can probably leave the umbrella behind for a short outing.','Not much rain is expected, so comfortable shoes are a good choice.']);
 const protection='Use broad-spectrum, water-resistant SPF 50+ on exposed skin, a hat, sunglasses and shade. Reapply every two hours outdoors and after swimming, sweating or towel-drying.';
 const sun=uv==null?'UV data is unavailable. Check local UV before outdoor plans and pack sun protection.':('Forecast daily peak UV '+uv.toFixed(1)+' · '+(uv<3?'Low. Brief outdoor trips generally need no special protection; use protection for prolonged exposure, reflective snow or water, or if you are particularly sun-sensitive.':uv<6?'Moderate. '+protection:uv<8?'High. '+protection+' Choose shaded walking routes.':uv<11?'Very high. '+protection+' Plan indoor breaks around peak UV.':'Extreme. '+protection+' Minimise outdoor exposure during peak UV.'));
 const plan=thunder?pick(['Make an indoor backup plan and check local severe weather warnings before travelling.','A good day to have an indoor alternative ready. Check local severe weather warnings before heading out.']):icy?'Allow extra time for travel, watch for slippery surfaces and warm up indoors regularly.':hi>=35?pick(['Move strenuous outings to cooler hours, drink water regularly, rest in cool places and check local heat warnings.','I’d save the long walks for morning or evening. Keep water handy, take cool indoor breaks and check local heat warnings.']):wind!>=35?'Strong winds may make exposed walks uncomfortable. Choose sheltered streets and check local warnings.':wet?pick(['A museum, covered market or cosy café makes a lovely backup plan.','Leave a little flexibility in your itinerary so a shower does not spoil your day.']):hi>=30?'Take water, choose shaded routes and give yourself a cool indoor break.':has([45,48])?'Fog can reduce visibility. Allow extra travel time and use well-lit routes.':c.isDay===false?'Heading out this evening? Bring a charged phone, choose well-lit routes and keep a layer handy.':pick(['A little fresh air and a comfortable walk could be a lovely part of your day.','If you are exploring somewhere new, leave time for a relaxed break and bring some water.','Pack comfortable shoes and a refillable bottle, and enjoy your day at your own pace.']);
 return [{title:'What to wear',icon:'🧥',text:clothing},{title:'Rain and footwear',icon:'☔',text:rain},{title:'Sun and essentials',icon:'🧴',text:sun},{title:'Plan your day',icon:'🧭',text:plan}];
}
export function packingTips(weather: WeatherForecast | null | undefined){
 const tips=travelAdvice(weather);
 return tips.length?tips.map(t=>t.text):['Choose a destination to see weather-aware travel tips.'];
}

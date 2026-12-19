import type {MapPoint} from './discovery.mjs';
import type {SearchLocation} from './mapProviders.mjs';
import {coordinate} from './mapData.mjs';
import {isPipTripCreationRequest} from './pipItinerary.mjs';

export const isDirectWeather=(q: string)=>!isPipTripCreationRequest(q)
 &&/\b(?:weather|forecast|temperature|what should i (?:pack|wear)|(?:will|is) it (?:going to )?(?:rain|snow))\b|天气|气温|预报|会下雨|会下雪|穿什么/iu.test(q)
 &&(!/\b(?:interest|exchange|currency|market)\s+rate\b|\bcurrency forecast\b|汇率/iu.test(q)||/\bweather\b|天气/iu.test(q));

type PipPlaceIntent = 'here' | 'events' | 'explore' | 'weather';

export function pipPlaceIntent(text: unknown): {kind: PipPlaceIntent; query: string} | null{
 const q=String(text).trim().replace(/[?!.。！？]+$/u,'').trim();
 const here=q.match(/^(?:i am|i['’]m|we are|we['’]re)\s+(?:currently\s+)?in\s+(.+?)(?:\s+now)?$/iu)||q.match(/^(?:我|我们)(?:现在|目前)?(?:正在|就在|在)\s*(.+)$/u);
 const events=q.match(/^(?:what(?:['’]s| is) on|what(?:['’]s| is) happening|(?:find |show me )?events)\s+in\s+(.+)$/iu)||q.match(/^(.{1,40}?)(?:的)?(?:活动|有什么活动)$/u);
 const explore=q.match(/^(?:please\s+)?(?:i(?:'d| would) like to |i want to )?(?:explore|show me around|things to do in)\s+(.+)$/iu)
   ||q.match(/^(?:我想|想|帮我|带我)?(?:探索|看看|逛逛)\s*(.+)$/u);
 const weather=q.match(/\b(?:weather|forecast|temperature|rain|snow|pack|wear)\b.{0,35}\b(?:in|for)\s+(.+)$/iu)
   ||q.match(/^(.{1,40}?)(?:的)?(?:天气|气温|预报)(?:怎么样|如何|如何啊)?$/u);
 let place=(here||events||explore||weather)?.[1]?.trim();
 if(weather&&!here&&!events&&!explore){
  place=place?.replace(/(?:\s+(?:(?:right )?now|today|tonight|tomorrow|the day after tomorrow|this weekend|next week|on \d{4}-\d{2}-\d{2}|(?:next |on )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))|(?:今天|今晚|明天|后天|现在|下周|这个周末))$/iu,'').trim();
 }
 if(!place||place.length>70||/^(?:a destination|somewhere|another city|a new city|nearby|local|here|me|my area|(?:my|this|the) trip|(?:this|that|the selected) day|当地|附近|这里|行程|这一天|这天|那天|其他城市|别的城市|目的地)$/iu.test(place))return null;
 return {kind:here?'here':events?'events':explore?'explore':'weather',query:place};
}
export function wantsNearby(text: unknown){
 return /\b(?:near me|nearby|around me|local food|local restaurants|where i am|my (?:actual |device )?location|weather here|forecast here|weather today|today's weather|what(?:'s| is) the weather|what should i pack|what should i wear)\b|附近|我这儿|我这里|我所在|我现在这|本地天气|当地天气/u.test(String(text).toLowerCase());
}
export function isNearbyDiscovery(text: unknown){
 return /\b(?:explore|visit|see|food|stay|restaurant|caf[eé]|hotel|things to do|transport|shop|supermarket)\b|景点|探索|超市|商场|酒店|住宿|餐厅|车站|去哪/u.test(String(text).toLowerCase());
}
export function publicDestinationLink(path: string,location?: Partial<SearchLocation> | null,type?: string){
 const params=new URLSearchParams();
 if(type==='food')params.set('view','food');
 const point=coordinate(location?.lat,location?.lng);
 if(point&&location?.label&&location.label!=='Current location'){
  params.set('destination',location.label.slice(0,100));
  params.set('lat',String(point.lat));params.set('lng',String(point.lng));
 }
 return path+(params.size?'?'+params.toString():'');
}
export function publicExploreLink(location?: Partial<SearchLocation> | null,type?: string){return publicDestinationLink('/attractions',location,type);}
export function publicAccommodationLink(location?: Partial<SearchLocation> | null){
 const point=coordinate(location?.lat,location?.lng);
 if(!point||!Number.isFinite(location?.lat)||!Number.isFinite(location?.lng)||
    !location?.label?.trim()||location.label==='Current location')return null;
 const result=publicExploreLink(location);
 return result.includes('?')?result+'&category=lodging':null;
}
export function publicExploreDestination(params: Pick<URLSearchParams,'get'>): SearchLocation | null{
 const label=params.get('destination')?.trim(),point=coordinate(params.get('lat'),params.get('lng'));
 return point&&label&&label.length<=100?{...point,label}:null;
}
export async function getPipLocalPosition(geo?: Pick<Geolocation,'getCurrentPosition'> | null,signal?: AbortSignal): Promise<SearchLocation | null>{
 if(!geo?.getCurrentPosition||signal?.aborted)return null;
 return new Promise(resolve=>{
  let timer: ReturnType<typeof setTimeout>;
  const finish=(point: MapPoint | null)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);resolve(point?{...point,label:'Current location'}:null);};
  const abort=()=>finish(null);
  timer=setTimeout(abort,5500);
  signal?.addEventListener('abort',abort,{once:true});
  try{geo.getCurrentPosition(p=>finish(coordinate(p.coords?.latitude,p.coords?.longitude)),abort,{timeout:5000,maximumAge:60000});}
  catch{abort();}
 });
}

import {fetchGlobalPlaceFeed,type MapPoint} from './discovery.ts';

type Query={type:'restaurants'|'attractions';point:MapPoint;cuisine:string;radius:number;city:string;category:string;publicCity:boolean};
type Feed=Awaited<ReturnType<typeof fetchGlobalPlaceFeed>>;
type Flight={controller:AbortController;result:Promise<Feed>;readers:number};
const MAX_CACHE=32,MAX_FLIGHTS=24,CLIENT_TTL=60_000,SERVER_FRESHNESS=120_000;
const keyOf=(q:Query)=>JSON.stringify([q.publicCity,q.type,q.point.lat,q.point.lng,q.city,q.radius,q.cuisine,q.category]);

/** Tab-memory only: exact, explicitly chosen public-city results may be reused
 * briefly. Private/device and arbitrary map coordinates exist only while their
 * request is active. A limited, empty, stale or timestamp-less result never
 * becomes an apparently fresh cache entry. */
export function createExplorePlaceRequests(load:typeof fetchGlobalPlaceFeed=fetchGlobalPlaceFeed,now=()=>Date.now()){
 const cache=new Map<string,{feed:Feed;until:number}>(),flights=new Map<string,Flight>();
 return async (q:Query,signal:AbortSignal,refresh=false):Promise<Feed>=>{
  signal.throwIfAborted();
  const key=keyOf(q),time=now();
  for(const [k,entry] of cache)if(entry.until<=time)cache.delete(k);
  if(refresh)cache.delete(key);
  let flight=flights.get(key);
  if(!flight){
   const saved=q.publicCity?cache.get(key):undefined;
   if(saved)return saved.feed;
   if(flights.size>=MAX_FLIGHTS)throw Object.assign(Error('Discovery is busy. Try again.'),{name:'ExploreRequestBusy'});
   const controller=new AbortController();
   const created:Flight={controller,readers:0,result:Promise.resolve().then(async()=>{
    controller.signal.throwIfAborted();
    const result=await load(q.type,q.point,q.cuisine,controller.signal,q.radius,q.city,q.category,{rememberAttractions:q.publicCity});
    controller.signal.throwIfAborted();
    const completed=now(),retrieved=Date.parse(result.retrievedAt??'');
    const until=Math.min(completed+CLIENT_TTL,retrieved+SERVER_FRESHNESS);
    if(q.publicCity&&!result.stale&&result.places.length&&Number.isFinite(retrieved)&&retrieved<=completed&&until>completed){
     cache.delete(key);
     if(cache.size>=MAX_CACHE)cache.delete(cache.keys().next().value!);
     cache.set(key,{feed:result,until});
    }
    return result;
   })};
   flight=created;flights.set(key,flight);
   const finish=()=>{if(flights.get(key)===created)flights.delete(key);};
   void created.result.then(finish,finish);
  }
  const current=flight;current.readers++;
  let abort=()=>{};
  const cancelled=new Promise<never>((_,reject)=>{abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
  try{const result=await Promise.race([current.result,cancelled]);signal.throwIfAborted();return result;}
  finally{
   signal.removeEventListener('abort',abort);
   if(--current.readers===0&&flights.get(key)===current){flights.delete(key);current.controller.abort();}
  }
 };
}
export const requestExplorePlaces=createExplorePlaceRequests();

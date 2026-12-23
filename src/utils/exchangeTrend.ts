export interface DailyQuote {date: string; rate: number | null}
interface QuotedDay extends DailyQuote {rate: number}

const dayMs = 86400000;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const code = /^[A-Z]{3}$/;
const keyDay = (value: Date) => value.toISOString().slice(0, 10);

export function weekDates(now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Array.from({length: 7}, (_, i) => keyDay(new Date(today - (6 - i) * dayMs)));
}

export function weeklyQuotes(rows: unknown, from: string, to: string, days: readonly string[]): DailyQuote[] {
  if (!Array.isArray(rows)) throw new TypeError('Unexpected historical rate data');
  const quotes = new Map<string, number>();
  const conflicting=new Set<string>();
  for (const row of rows as (Partial<Record<'date' | 'base' | 'quote' | 'rate', unknown>> | null)[]) {
    if (row && row.base === from && row.quote === to && typeof row.date === 'string' && isoDay.test(row.date) && days.includes(row.date) &&
        typeof row.rate === 'number' && Number.isFinite(row.rate) && row.rate > 0) {
      // Two different rates with identical pair/date and no distinct authority
      // are conflicting evidence. Never let upstream array order choose a quote.
      if (quotes.has(row.date)&&quotes.get(row.date)!==row.rate)conflicting.add(row.date);
      else quotes.set(row.date,row.rate);
    }
  }
  return days.map(date => ({date, rate: conflicting.has(date)?null:quotes.get(date) ?? null}));
}

export function trendSummary(rows: readonly DailyQuote[]) {
  const present = rows.filter((row): row is QuotedDay => row.rate !== null);
  const latest = present.at(-1), previous = present.at(-2);
  const values = present.map(p => p.rate);
  return {latest, previous, low: values.length ? Math.min(...values) : null,
    high: values.length ? Math.max(...values) : null,
    change: latest && previous ? (latest.rate / previous.rate - 1) * 100 : null};
}

type HistoricalPending={controller:AbortController;promise:Promise<DailyQuote[]>;readers:number};
type HistoricalState={cache:Map<string,{quotes:DailyQuote[];expires:number}>;active:Map<string,HistoricalPending>};
const historicalState=new WeakMap<typeof fetch,HistoricalState>();
const validDate=(date:string)=>isoDay.test(date)&&Number.isFinite(Date.parse(date))&&keyDay(new Date(date))===date;
export async function loadWeeklyQuotes(from:string,to:string,days:readonly string[],signal?:AbortSignal,request=fetch):Promise<DailyQuote[]>{
 signal?.throwIfAborted();
 // This tool is a seven-day public quote, not an unbounded historical API.
 if(!code.test(from)||!code.test(to)||from===to||days.length<1||days.length>7||
   days.some((day,i)=>!validDate(day)||(i>0&&Date.parse(day)-Date.parse(days[i-1])!==dayMs)))return [];
 const query=new URLSearchParams({base:from,quotes:to,from:days[0],to:days.at(-1)!});
 const key=query.toString(),state=historicalState.get(request)??{cache:new Map(),active:new Map()};
 historicalState.set(request,state);
 const cached=state.cache.get(key);
 if(cached&&Date.now()<cached.expires)return cached.quotes;
 if(cached)state.cache.delete(key);
 let pending=state.active.get(key);
 if(!pending){
  if(state.active.size>=16)throw Error('Historical exchange rates are temporarily busy');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort('history timeout'),8000);
  const entry:HistoricalPending={controller,readers:0,promise:Promise.resolve().then(async()=>{
   controller.signal.throwIfAborted();
   const response=await request('https://api.frankfurter.dev/v2/rates?'+key,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(response.status===404||response.status===422)return weeklyQuotes([],from,to,days);
   if(!response.ok)throw Error('Historical exchange rates are unavailable');
   const quotes=weeklyQuotes(await response.json(),from,to,days);
   controller.signal.throwIfAborted();
   // A zero-quote result is distinct from failure but can be rechecked later.
   if(quotes.some(row=>row.rate!==null)){
    if(state.cache.size>=30)state.cache.delete(state.cache.keys().next().value!);
    state.cache.set(key,{quotes,expires:Date.now()+300000});
   }
   return quotes;
  })};
  state.active.set(key,entry);pending=entry;
  const forget=()=>{clearTimeout(timer);if(state.active.get(key)===entry)state.active.delete(key);};
  void entry.promise.then(forget,forget);
 }
 const entry=pending;entry.readers++;
 let abort:(()=>void)|undefined;
 try{
  const canceled=signal?new Promise<never>((_,reject)=>{
   abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});
  }):undefined;
  const quotes=await(canceled?Promise.race([entry.promise,canceled]):entry.promise);
  signal?.throwIfAborted();return quotes;
 }finally{
  if(abort)signal?.removeEventListener('abort',abort);
  if(--entry.readers===0&&state.active.get(key)===entry){
   state.active.delete(key);entry.controller.abort();
  }
 }
}

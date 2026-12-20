const ratesUrl = 'https://open.er-api.com/v6/latest/USD';
const hour = 3_600_000;
const referenceMaxAge = 48 * hour;
type CurrencyRates = Record<string, number>;
export interface RateSnapshot {rates: CurrencyRates; updated: number; expires: number}
export const isOldReferenceRate = (value: Pick<RateSnapshot,'updated'>, now = Date.now()) =>
  now - value.updated > referenceMaxAge;
type RateResponse = {result?: unknown; base_code?: unknown; rates?: Record<string, unknown>; time_last_update_unix?: number; time_next_update_unix?: number};
type RateCache = {cached?: RateSnapshot; pending?: Promise<RateSnapshot>};
const sources = new WeakMap<typeof fetch, RateCache>();

const isRate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function normalizeRates(value: unknown, now = Date.now()): RateSnapshot {
  const data = value as RateResponse | null | undefined;
  if (data?.result !== 'success' || data.base_code !== 'USD' || data.rates?.USD !== 1) {
    throw new Error('Invalid exchange rates');
  }
  const updated = data.time_last_update_unix! * 1000;
  if (!Number.isFinite(updated) || updated <= 0 || updated > now + 300_000) {
    throw new Error('Invalid exchange rate date');
  }
  const rates = Object.fromEntries(Object.entries(data.rates).filter((entry): entry is [string, number] => /^[A-Z]{3}$/.test(entry[0]) && isRate(entry[1])));
  if (Object.keys(rates).length < 2) throw new Error('No exchange rates available');
  const nextUpdate = data.time_next_update_unix! * 1000;
  const providerExpiry = Number.isFinite(nextUpdate) && nextUpdate > now ? nextUpdate : now + hour;
  // A stale public reference may still be useful with a label. Do not cache it
  // as long as a current quote, even if the provider advertises a later update.
  const freshnessExpiry = isOldReferenceRate({updated}, now) ? now + hour : updated + referenceMaxAge;
  return { rates, updated, expires: Math.min(providerExpiry, freshnessExpiry, now + 25 * hour) };
}

function waitForRates(pending: Promise<RateSnapshot>, signal?: AbortSignal) {
  if (!signal) return pending;
  return new Promise<RateSnapshot>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, {once:true});
    pending.then(value => {
      signal.removeEventListener('abort', abort);
      resolve(value);
    }, error => {
      signal.removeEventListener('abort', abort);
      reject(error);
    });
  });
}

export async function loadExchangeRates(signal?: AbortSignal, fetchImpl: typeof fetch = fetch) {
  signal?.throwIfAborted();
  const state = sources.get(fetchImpl) ?? {};
  sources.set(fetchImpl, state);
  if (state.cached && state.cached.expires > Date.now()) return state.cached;
  // Currency, Pip and Spending can open together. One bounded public request
  // is shared, without disclosing an amount, destination or currencies.
  if (!state.pending) {
    state.pending = Promise.resolve().then(async () => {
      const deadline = AbortSignal.timeout(8000);
      const response = await fetchImpl(ratesUrl, {signal:deadline, credentials:'omit', referrerPolicy:'no-referrer'});
      if (!response.ok) throw new Error('Exchange rates are unavailable');
      const data = normalizeRates(await response.json());
      deadline.throwIfAborted();
      state.cached = data;
      return data;
    }).finally(() => { state.pending = undefined; });
  }
  // Closing a single consumer must not cancel other active readers.
  return waitForRates(state.pending, signal);
}

export function readAmount(input: unknown) {
  const value = String(input).trim();
  if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000_000 ? amount : null;
}

export function convertAmount(rates: CurrencyRates | null | undefined, raw: unknown, from: string, to: string) {
  const amount = readAmount(raw);
  if (amount === null || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;
  const first = rates?.[from], second = rates?.[to];
  if (!isRate(first) || !isRate(second)) return null;
  const rate = second / first;
  const total = amount * rate;
  return Number.isFinite(rate) && Number.isFinite(total) ? { amount, rate, total } : null;
}

export type EstimatedCost = Readonly<{amount:number|null;currency:string}>;
type UnknownEstimate = {status:'unknown-price'|'unknown-rate'};
export type CostComparison = UnknownEstimate | {status:'ok';before:number;after:number;currency:string;rateUpdatedAt:number|null};

/** Compare estimates only. Never use a fresh quote to rewrite an actual payment. */
export function compareEstimatedCosts(snapshot:RateSnapshot|null,before:readonly EstimatedCost[],after:readonly EstimatedCost[],currency:string,now=Date.now()):CostComparison {
 const code=(value:string)=>/^[A-Z]{3}$/.test(value);
 if(!code(currency))return {status:'unknown-rate'};
 if(!before.length||!after.length)return {status:'unknown-price'};
 const rows=[...before,...after];
 if(rows.some(row=>!code(row.currency)||row.amount===null||readAmount(row.amount)===null))return {status:'unknown-price'};
 const needsQuote=rows.some(row=>row.currency!==currency);
 if(needsQuote&&(!snapshot||!Number.isFinite(now)||!Number.isFinite(snapshot.updated)||!Number.isFinite(snapshot.expires)||
   snapshot.updated<=0||snapshot.updated>now+300_000||isOldReferenceRate(snapshot,now)||snapshot.expires<=now))
  return {status:'unknown-rate'};
 const sum=(prices:readonly EstimatedCost[])=>{
  let total=0;
  for(const {amount,currency:source} of prices){
   const value=source===currency?amount:convertAmount(snapshot?.rates,amount,source,currency)?.total;
   if(typeof value!=='number')return null;
   total+=value;
  }
  return Number.isFinite(total)?total:null;
 };
 const a=sum(before),b=sum(after);
 if(a===null||b===null)return {status:'unknown-rate'};
 return {status:'ok',before:a,after:b,currency,rateUpdatedAt:needsQuote?snapshot!.updated:null};
}

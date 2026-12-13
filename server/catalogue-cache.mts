type CacheValue<T> = {value: T; storedAt: number};
type CacheEntry<T> = {complete?: CacheValue<T>; degraded?: CacheValue<T>};
type Policy<T> = {
 freshMs: number;
 staleMs: number;
 degradedMs?: number;
 canStore?: (value: T) => boolean;
 fallback: (value: T) => T;
};

const unavailable = (error: unknown): boolean =>
  error !== null && typeof error === 'object' && 'status' in error && error.status === 503;

export function createCatalogueCache<T>({
 now = () => performance.now(), maxEntries = 150, maxInflight = 64,
}: {now?: () => number; maxEntries?: number; maxInflight?: number} = {}) {
 const cache = new Map<string, CacheEntry<T>>();
 const inflight = new Map<string, Promise<T>>();

 function remember(key: string, value: T, complete: boolean) {
  const previous=cache.get(key);
  cache.delete(key);
  if (cache.size >= maxEntries) {
   const oldest = cache.keys().next();
   if (!oldest.done) cache.delete(oldest.value);
  }
  const snapshot={value, storedAt:now()};
  cache.set(key,complete?{complete:snapshot}:{complete:previous?.complete,degraded:snapshot});
 }
 function get(key: string, policy: Policy<T>, load: () => Promise<T>): Promise<T> {
  const entry=cache.get(key);
  const hit = entry?.complete;
  const short=entry?.degraded;
  if(short && now()-short.storedAt<(policy.degradedMs ?? 0))return Promise.resolve(short.value);
  const startAge = hit ? now() - hit.storedAt : Infinity;
  if (hit && startAge < policy.freshMs) return Promise.resolve(hit.value);
  const pending = inflight.get(key);
  if (pending) return pending;
  if (inflight.size >= maxInflight) {
   if (hit && startAge <= policy.staleMs) return Promise.resolve(policy.fallback(hit.value));
   return Promise.reject(Object.assign(Error('Provider unavailable.'), {status: 503}));
  }
  const job = Promise.resolve().then(load).then(value => {
   // A partial refresh is visible but cannot overwrite the last full result
   // or reset the age of that last known-good snapshot.
   const complete=policy.canStore?.(value) !== false;
   if(complete || (policy.degradedMs ?? 0)>0) remember(key,value,complete);
   return value;
  }).catch((error: unknown) => {
   if (hit && unavailable(error) && now() - hit.storedAt <= policy.staleMs) return policy.fallback(hit.value);
   throw error;
  }).finally(() => { inflight.delete(key); });
  inflight.set(key, job);
  return job;
 }
 return {get};
}

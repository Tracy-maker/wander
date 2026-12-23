import {boundedProviderJson} from './request-security.mjs';
/** Shared by read-only travel data endpoints. Each runtime keeps bounded local state. */
const retryableStatuses = new Set([500, 502, 503, 504]);
const transientNetworkCodes = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETDOWN', 'ENETUNREACH', 'ETIMEDOUT',
  'EAI_AGAIN', 'ENOTFOUND', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
]);

export class ProviderHttpFailure extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;
  readonly quotaExhausted: boolean;
  constructor(status: number, retryAfterMs: number | null, quotaExhausted=false) {
    super('Provider unavailable');
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.quotaExhausted = quotaExhausted;
  }
}
export class ProviderCoolingDown extends Error {
  constructor() { super('Provider unavailable during a short cooldown'); }
}

function transient(error: unknown): {retryAfterMs: number | null} | null {
  if (error instanceof ProviderHttpFailure) {
    return retryableStatuses.has(error.status) || error.status === 429
      ? {retryAfterMs: error.retryAfterMs}
      : null;
  }
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return {retryAfterMs: null};
    const code = (error.cause as {code?: unknown} | undefined)?.code;
    if (error instanceof TypeError && typeof code === 'string' && transientNetworkCodes.has(code)) {
      return {retryAfterMs: null};
    }
  }
  return null;
}

type CircuitState = {
  stage: 'closed' | 'open' | 'probe';
  faults: number;
  firstFaultAt: number;
  waitUntil: number;
  generation: number;
};
type CircuitOptions = {
  now?: () => number;
  threshold?: number;
  windowMs?: number;
  cooldownMs?: number;
  maximumCooldownMs?: number;
  maxProviders?: number;
};

export function createProviderCircuit({
  now = () => performance.now(), threshold = 3, windowMs = 30_000, cooldownMs = 30_000,
  maximumCooldownMs = 120_000, maxProviders = 32,
}: CircuitOptions = {}) {
  const states = new Map<string, CircuitState>();
  async function run<T>(key: string, operation: () => Promise<T>, callerSignal?: AbortSignal): Promise<T> {
    callerSignal?.throwIfAborted();
    const start = now();
    let state = states.get(key);
    if (!state) {
      // Never evict a cooling-down provider just to track a new one.
      if (states.size >= maxProviders) {
        const replace = [...states].find(([, current]) => current.stage === 'closed');
        if (replace) states.delete(replace[0]);
        else return operation();
      }
      state = {stage: 'closed', faults: 0, firstFaultAt: start, waitUntil: 0, generation: 0};
      states.set(key, state);
    }
    if (state.stage !== 'closed' && start < state.waitUntil) throw new ProviderCoolingDown();
    if (state.stage !== 'closed') {
      // One real request, not a scheduled probe. A stale result cannot undo a
      // later transition. The lease also recovers if a transport never settles.
      state.stage = 'probe';
      state.waitUntil = start + 10_000;
      state.generation++;
    }
    const generation = state.generation;
    const isCurrent = () => states.get(key) === state && state.generation === generation;
    const reset = () => {
      state.stage = 'closed';
      state.faults = 0;
      state.waitUntil = 0;
    };
    try {
      const result = await operation();
      if (isCurrent()) reset();
      return result;
    } catch (error) {
      if (isCurrent()) {
        const failure = callerSignal?.aborted ? null : transient(error);
        if (!failure) {
          if (state.stage === 'probe' && callerSignal?.aborted) {
            // A caller abort did not establish recovery. Let a new caller try.
            state.stage = 'open';
            state.waitUntil = now();
          } else if (state.stage === 'probe' || error instanceof ProviderHttpFailure) {
            // Normal 4xx responses say nothing has failed at the transport level.
            reset();
          }
        } else {
          const end = now();
          if (end - state.firstFaultAt >= windowMs || state.faults === 0) {
            state.firstFaultAt = end;
            state.faults = 0;
          }
          state.faults++;
          if (state.stage === 'probe' || state.faults >= threshold || failure.retryAfterMs !== null) {
            state.stage = 'open';
            state.waitUntil = end + Math.min(maximumCooldownMs, Math.max(cooldownMs, failure.retryAfterMs ?? 0));
            state.generation++;
          }
        }
      }
      throw error;
    }
  }
  return {run};
}

// Injected fetches have isolated state (including test fixtures). Real providers
// are bucketed by the internal, fixed URL origin, never by a user query or IP.
const circuits = new WeakMap<typeof fetch, ReturnType<typeof createProviderCircuit>>();
function circuitFor(fetchImpl: typeof fetch) {
  let circuit = circuits.get(fetchImpl);
  if (!circuit) { circuit = createProviderCircuit(); circuits.set(fetchImpl, circuit); }
  return circuit;
}

function retryAfter(value: string | null): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  const ms = /^\d+$/.test(trimmed) ? Number(trimmed) * 1000 : Date.parse(trimmed) - Date.now();
  return Number.isNaN(ms) ? null : Math.max(0, ms);
}

// Server-controlled public provider origins, not listing links or user URLs.
// Fixture-only injected transports may use synthetic HTTPS origins, but
// production fetch can reach only these reviewed hosts.
const publicProviderHosts=new Set(['api.open-meteo.com','api.openstreetmap.org','api.lml.live',
 'app.ticketmaster.com','comealone.app','commons.wikimedia.org','data.brisbane.qld.gov.au',
 'en.wikipedia.org','en.wikivoyage.org','headliner.guide','joino.me','overpass-api.de',
 'overpass.private.coffee','photon.komoot.io','travel-advisor.p.rapidapi.com','www.ticketfairy.com','www.wikidata.org']);
export async function providerJson<T>(url: string, options: RequestInit = {}, {
  fetchImpl = fetch, timeoutMs = 6500, retryGet = false, retryNetwork = false, quotaRemainingHeader,
}: {fetchImpl?: typeof fetch; timeoutMs?: number; retryGet?: boolean; retryNetwork?: boolean; quotaRemainingHeader?: string} = {}): Promise<T> {
  const target=new URL(url);
  if(target.protocol!=='https:'||target.username||target.password||target.port||target.hash||
     fetchImpl===fetch&&!publicProviderHosts.has(target.hostname))throw Error('Unapproved provider endpoint.');
  return circuitFor(fetchImpl).run(target.origin, async () => {
    const start = performance.now();
    const get = (options.method || 'GET').toUpperCase() === 'GET';
    const attempt = (milliseconds: number) => {
      const deadline = AbortSignal.timeout(Math.max(1, Math.ceil(milliseconds)));
      const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
      return fetchImpl(url, {...options, redirect:'error', signal});
    };
    const remaining = () => timeoutMs - (performance.now() - start);
    let response: Response, retried = false;
    try {
      response = await attempt(get && retryGet ? Math.min(4500, timeoutMs) : timeoutMs);
    } catch (error) {
      // Retry only opted-in event GETs, inside the same overall deadline.
      // A caller cancellation or non-transient failure must never retry.
      if (!get || !retryGet || !retryNetwork || options.signal?.aborted || !transient(error) || remaining() <= 500) throw error;
      retried = true;
      response = await attempt(remaining());
    }
    // One retry total, and never against a Retry-After hint.
    if (get && retryGet && !retried && !options.signal?.aborted &&
        retryableStatuses.has(response.status) && !response.headers.has('Retry-After') && remaining() > 500) {
      void response.body?.cancel().catch(() => {});
      response = await attempt(remaining());
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      const explicitQuotaExhaustion = response.status === 429 && Boolean(quotaRemainingHeader) && response.headers.get(quotaRemainingHeader!)?.trim() === '0';
      throw new ProviderHttpFailure(response.status, retryAfter(response.headers.get('Retry-After')), explicitQuotaExhaustion);
    }
    return boundedProviderJson(response) as Promise<T>;
  }, options.signal ?? undefined);
}

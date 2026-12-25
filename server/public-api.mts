import {boundedQuery,requestAddress} from './request-security.mjs';
import {apiVersion, versionHeaders} from './api-contract.mjs';

export interface PublicRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: {remoteAddress?: string};
  query?: Record<string, string | string[] | undefined>;
}
export interface PublicResponse {
  setHeader(name: string, value: string): unknown;
  status(code: number): {json(value: unknown): unknown};
}
// Route-specific response copy and safe upstream-error visibility belong together.
const routePolicy = {
  'city-guide': { unavailable: 'City guide unavailable. Try again shortly.' },
  discover: { unavailable: 'Provider unavailable.', showKnownError: true },
  events: { unavailable: 'Provider unavailable.', showKnownError: true },
  'trip-location': { unavailable: 'Location lookup unavailable.', throttled: 'Too many requests.' },
} satisfies Record<string, {unavailable: string; throttled?: string; showKnownError?: boolean}>;
export type PublicRoute = keyof typeof routePolicy;
const defaultThrottleMessage = 'Too many requests. Try again shortly.';
const hits = new Map<string, {count: number; until: number}>();
function limited(address: string, route: PublicRoute) {
  const now = Date.now();
  for (const [key, value] of hits) if (value.until <= now) hits.delete(key);
  const key = route + ':' + address;
  if (!hits.has(key) && hits.size >= 1000) return true;
  const hit = hits.get(key) ?? {count: 0, until: now + 60_000};
  hits.set(key, hit);
  return ++hit.count > 20;
}

const knownErrors = new Set([
  'Invalid place search.', 'Invalid search distance.', 'Invalid place category.',
  'Invalid event search.', 'Invalid city time zone.',
  'No usable place results from the connected providers. Use the external map or try another area.',
  'This map category is temporarily unavailable. Try again shortly.',
  'Connected event sources are temporarily unavailable.', 'Event sources timed out.', 'Event sources are temporarily rate limited.',
]);

type Counter = {
  requests: number; ok: number; degraded: number; invalid: number; throttled: number; failed: number;
  latencyMs: {under100: number; under500: number; under2000: number; under7000: number; atLeast7000: number};
};
function blankCounters(): Counter {
  return {
    requests: 0, ok: 0, degraded: 0, invalid: 0, throttled: 0, failed: 0,
    latencyMs: {under100: 0, under500: 0, under2000: 0, under7000: 0, atLeast7000: 0},
  };
}
type MetricsOptions = {
  now?: () => number; report?: typeof console.info; batchSize?: number; windowMs?: number;
};
export function createApiMetrics({
  now = () => performance.now(), report = console.info, batchSize = 20, windowMs = 60_000,
}: MetricsOptions = {}) {
  const counters = new Map<PublicRoute, {start: number; values: Counter}>();
  function record(route: PublicRoute, status: number, elapsedMs: number, degraded: boolean) {
    const at = now();
    const metric = counters.get(route) ?? {start: at, values: blankCounters()};
    counters.set(route, metric);
    const value = metric.values;
    value.requests++;
    const outcome = status === 429 ? 'throttled' : status >= 500 ? 'failed'
      : status >= 400 ? 'invalid' : degraded ? 'degraded' : 'ok';
    value[outcome]++;
    const band = elapsedMs < 100 ? 'under100' : elapsedMs < 500 ? 'under500'
      : elapsedMs < 2000 ? 'under2000' : elapsedMs < 7000 ? 'under7000' : 'atLeast7000';
    value.latencyMs[band]++;
    if (value.requests >= batchSize || at - metric.start >= windowMs) {
      counters.delete(route);
      // No user data, queries, network addresses, URLs, provider errors or exact request timings.
      report('wander.api.summary', {route, apiVersion, ...value});
    }
  }
  return {record};
}
const apiMetrics = createApiMetrics();

type RouteOptions = {
  run: (request: PublicRequest) => Promise<unknown>;
  rateLimited?: typeof limited;
  env?: NodeJS.ProcessEnv;
  metrics?: ReturnType<typeof createApiMetrics>;
  now?: () => number;
};
export function createPublicHandler(route: PublicRoute, {
  run, rateLimited = limited, env = process.env, metrics = apiMetrics,
  now = () => performance.now(),
}: RouteOptions) {
  const policy = routePolicy[route];
  let active=0;
  return async (request: PublicRequest, response: PublicResponse) => {
    const start = now();
    versionHeaders(response);
    const send = (status: number, value: unknown) => {
      if (env.API_METRICS_ENABLED === 'true') {
        const result = value as {partial?: boolean; degraded?: boolean; stale?: boolean} | null;
        try {
          metrics.record(route, status, Math.max(0, now() - start), result?.partial === true || result?.degraded === true || result?.stale === true);
        } catch {/* Monitoring must not interrupt a response. */}
      }
      return response.status(status).json(value);
    };
    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return send(405, {message: 'GET required.'});
    }
    if(!boundedQuery(request.query))return send(400,{message:'Invalid query.'});
    const address = requestAddress(request,env);
    if (active>=12 || rateLimited(address, route)) {
      response.setHeader('Retry-After', '60');
      return send(429, {message: 'throttled' in policy ? policy.throttled : defaultThrottleMessage});
    }
    active++;
    try {
      return send(200, await run(request));
    } catch (error) {
      const e = error as {status?: number; message?: string} | null;
      const sourceThrottle=route==='events'&&e?.status===429&&e.message==='Event sources are temporarily rate limited.';
      const status = e?.status === 400 ? 400 : sourceThrottle ? 429 : 503;
      const message = 'showKnownError' in policy && policy.showKnownError && e?.message && knownErrors.has(e.message)
        ? e.message
        : policy.unavailable;
      return send(status, {message});
    } finally {active--;}
  };
}

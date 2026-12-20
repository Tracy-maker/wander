// Explicit browser configuration. Keep the legacy variable names so that
// existing Vercel and local project settings work with either bundler.
export const publicClientKeys = Object.freeze([
  'REACT_APP_AGENT_URL',
  'REACT_APP_FIREBASE_API_KEY',
  'REACT_APP_FIREBASE_APP_ID',
  'REACT_APP_FIREBASE_AUTH_DOMAIN',
  'REACT_APP_FIREBASE_MESSAGING_SENDER_ID',
  'REACT_APP_FIREBASE_PROJECT_ID',
  'REACT_APP_FIREBASE_STORAGE_BUCKET',
  'REACT_APP_MAP_GEOCODER_URL',
  'REACT_APP_MAP_MELBOURNE_FALLBACK',
  'REACT_APP_MAP_OVERPASS_URL',
  'REACT_APP_MAP_TILE_ATTRIBUTION',
  'REACT_APP_MAP_TILE_URL',
  'REACT_APP_TRIP_SYNC_ENABLED',
  'REACT_APP_TRIP_STAY_SYNC_ENABLED',
  'REACT_APP_TRIP_WORKSPACE_ENABLED',
  'REACT_APP_WEATHER_URL',
] as const);

const firebaseKeys = [
  'API_KEY', 'APP_ID', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID',
] as const;
const requiredFirebaseKeys = ['API_KEY', 'APP_ID', 'AUTH_DOMAIN', 'PROJECT_ID'] as const;
export const previewFirebaseEnvPrefix = 'REACT_APP_PREVIEW_FIREBASE_';

type BuildEnv = Readonly<Record<string, string | undefined>>;

// A hosted preview must not fall back to the default (often production) Firebase project,
// even when a preview inherits a true sync flag. Never mix staging and default settings.
export function resolveBrowserEnv(env: BuildEnv, platform: BuildEnv): BuildEnv {
  const vercelEnv = platform.VERCEL_ENV;
  const target = platform.VERCEL_TARGET_ENV;
  const hostedPreview = vercelEnv === 'preview' ||
    (Boolean(target) && target !== 'production' && target !== 'development') ||
    (platform.VERCEL === '1' && !vercelEnv && !target);
  if (!hostedPreview) return env;
  const isolated = (key: typeof firebaseKeys[number]) => env[previewFirebaseEnvPrefix + key]?.trim() || undefined;
  const defaultProject = env.REACT_APP_FIREBASE_PROJECT_ID?.trim().toLowerCase();
  const defaultDomain = env.REACT_APP_FIREBASE_AUTH_DOMAIN?.trim().toLowerCase().replace(/\.$/, '');
  const sandboxProject = isolated('PROJECT_ID')?.toLowerCase();
  const sandboxDomain = isolated('AUTH_DOMAIN')?.toLowerCase().replace(/\.$/, '');
  const distinct = Boolean(defaultProject && defaultDomain && sandboxProject !== defaultProject && sandboxDomain !== defaultDomain);
  const ready = distinct && requiredFirebaseKeys.every(key => isolated(key));
  return {
    ...env,
    ...Object.fromEntries(firebaseKeys.map(key => ['REACT_APP_FIREBASE_' + key, ready ? isolated(key) : undefined])),
    REACT_APP_TRIP_SYNC_ENABLED: ready && env.REACT_APP_TRIP_SYNC_ENABLED === 'true' ? 'true' : undefined,
    REACT_APP_TRIP_WORKSPACE_ENABLED: ready && env.REACT_APP_TRIP_SYNC_ENABLED === 'true' &&
      env.REACT_APP_TRIP_WORKSPACE_ENABLED === 'true' ? 'true' : undefined,
    REACT_APP_TRIP_STAY_SYNC_ENABLED: ready && env.REACT_APP_TRIP_SYNC_ENABLED === 'true' &&
      env.REACT_APP_TRIP_WORKSPACE_ENABLED === 'true' && env.REACT_APP_TRIP_STAY_SYNC_ENABLED === 'true' ? 'true' : undefined,
  };
}

// A prefix alone is not enough; e.g. REACT_APP_AGENT_URL_PRIVATE is not approved.
// Do not mutate the Node process or serialize process.env as a whole.
export function clientEnvDefines(env: Readonly<Record<string, string | undefined>>): Record<string, string> {
  return Object.fromEntries(publicClientKeys.map(key => [
    'process.env.' + key,
    typeof env[key] === 'string' ? JSON.stringify(env[key]) : 'undefined',
  ]));
}

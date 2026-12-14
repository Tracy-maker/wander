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
  'REACT_APP_GOOGLE_MAPS_API_KEY', // Only browser-restricted Google Maps keys.
  'REACT_APP_MAP_GEOCODER_URL',
  'REACT_APP_MAP_MELBOURNE_FALLBACK',
  'REACT_APP_MAP_OVERPASS_URL',
  'REACT_APP_MAP_TILE_ATTRIBUTION',
  'REACT_APP_MAP_TILE_URL',
  'REACT_APP_SUPPORT_CARD_URL',
  'REACT_APP_SUPPORT_PAYPAL_URL',
  'REACT_APP_SUPPORT_URL',
  'REACT_APP_TRIP_SYNC_ENABLED',
  'REACT_APP_TRIP_WORKSPACE_ENABLED',
  'REACT_APP_WEATHER_URL',
] as const);

// A prefix alone is not enough; e.g. REACT_APP_AGENT_URL_PRIVATE is not approved.
// Do not mutate the Node process or serialize process.env as a whole.
export function clientEnvDefines(env: Readonly<Record<string, string | undefined>>): Record<string, string> {
  return Object.fromEntries(publicClientKeys.map(key => [
    'process.env.' + key,
    typeof env[key] === 'string' ? JSON.stringify(env[key]) : 'undefined',
  ]));
}

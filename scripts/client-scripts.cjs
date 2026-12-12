// CRA treats every REACT_APP_ value as public. Allow only reviewed settings
// even if a workspace or deployment adds a stale or misnamed provider key.
const allowed = new Set([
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
  'REACT_APP_WEATHER_URL',
]);

function scrubClientEnv(env) {
  for (const key of Object.keys(env)) {
    if (/^REACT_APP_/i.test(key) && !allowed.has(key)) delete env[key];
  }
}

if (require.main === module) {
  const [command] = process.argv.splice(2, 1);
  if (command !== 'start' && command !== 'build') throw new Error('Choose start or build.');
  process.env.NODE_ENV = process.env.BABEL_ENV = command === 'build' ? 'production' : 'development';
  require('react-scripts/config/env'); // Load CRA's .env files once, then filter.
  scrubClientEnv(process.env);
  require(`react-scripts/scripts/${command}`);
}

module.exports = { scrubClientEnv };

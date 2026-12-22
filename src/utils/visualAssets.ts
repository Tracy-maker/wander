// Versioned public photographs, on the isolated Spark Firebase Hosting site.
// This origin contains only anonymous static media and public source credits.
const VISUAL_ORIGIN='https://wanderwhiz-assets.web.app/v1/visuals/';
export const visualAsset=(path:string)=>VISUAL_ORIGIN+path;


// Only paths listed in the approved static manifest may use this public origin.
// All controls remain functional if Firebase Hosting is unavailable or quota-limited.
const artworkOrigin = 'https://wanderwhiz-assets.web.app/v1';
export const localArtworkPaths = [
 '/assets/Home.webp','/assets/world-land.svg','/favicon.ico','/share-card.png','/wanderwhiz.svg','/wander-repair-crew.svg',
 '/guide/pip-storybook-blue.webp','/guide/my-trip-companions.webp',
 '/guide/home-photo/discover.webp','/guide/home-photo/plan.webp','/guide/home-photo/adapt.webp','/guide/home-photo/journey.webp',
 '/guide/user-guide/weather.webp','/guide/user-guide/explore.webp','/guide/user-guide/agenda.webp','/guide/user-guide/trip.webp',
 '/guide/user-guide/currency.webp','/guide/user-guide/rain.webp','/guide/user-guide/sleep.webp','/guide/user-guide/walk.webp',
 '/guide/user-guide/spend.webp','/guide/user-guide/time.webp','/guide/user-guide/skip.webp','/guide/user-guide/overview.webp',
 '/guide/user-guide/guide-walker-still.webp','/guide/user-guide/guide-walker-walk.webp',
] as const;
const exactArtwork = new Set<string>(localArtworkPaths);
export function artworkUrl(path:string):string|null {
 if (!exactArtwork.has(path)) return null;
 // The approved guide photo is a new immutable version; old path remains untouched.
 return artworkOrigin + (path === '/guide/user-guide/trip.webp'?'/guide/user-guide/trip-8cf375fa.webp':path);
}


// Local development and the regression suite use the checked-in offline copies.
// Production and previews use the immutable public source, then fall back on error.
export function runtimeArtworkUrl(path:string):string|null {
 if(typeof location === 'undefined' || (!import.meta.env.DEV && ['localhost','127.0.0.1','[::1]'].includes(location.hostname))) return null;
 return artworkUrl(path);
}


// CDN-only decorative photographs. Critical branding and interactive sprites keep
// tiny same-origin fallbacks; these stills can degrade to a neutral panel instead.
export const cloudOnlyArtworkPaths = [
 '/guide/user-guide/trip.webp',
 '/guide/home-photo/adapt.webp',
 '/guide/home-photo/discover.webp',
 '/guide/home-photo/journey.webp',
 '/guide/home-photo/plan.webp',
 '/guide/user-guide/weather.webp',
 '/guide/user-guide/explore.webp',
 '/guide/user-guide/agenda.webp',
 '/guide/user-guide/currency.webp',
 '/guide/user-guide/rain.webp',
 '/guide/user-guide/sleep.webp',
 '/guide/user-guide/walk.webp',
 '/guide/user-guide/spend.webp',
 '/guide/user-guide/time.webp',
 '/guide/user-guide/skip.webp',
 '/guide/my-trip-companions.webp',
] as const;
const cloudOnlyArtwork = new Set<string>(cloudOnlyArtworkPaths);
export const isCloudOnlyArtwork=(path:string)=>cloudOnlyArtwork.has(path);

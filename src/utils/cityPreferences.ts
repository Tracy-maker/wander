import { WORLD_CITIES } from './worldTime.mjs';
import { coordinate } from './mapData.mjs';
import {cityQueryParts,lookupPublicCityRows,matchingCityRows,type CityProviderRow} from './globalCityLookup.ts';

export interface ClockCity {name: string; zone: string; lat: number; lng: number; country?:string}
export interface ClockPreferences {home: ClockCity | null; favorites: ClockCity[]}
export type ClockAction = 'add' | 'remove' | 'home' | 'local';
type RawCity = Partial<Record<keyof ClockCity, unknown>>;
type GeocodingResult = CityProviderRow;
export const MAX_FAVORITES = 3; // Maximum named clocks, including the optional home city.
export const availableFavoriteClocks=(preferences:ClockPreferences)=>MAX_FAVORITES-(preferences.home?1:0);
const MAX_SAVED_FAVORITES = 6; // Preserve older selections while limiting new additions.
export const CITY_STORAGE = 'wanderwhiz.clock.preferences.v1';

const DEFAULT_FAVORITES = ['London', 'Tokyo', 'New York'];

export function cityKey(c: ClockCity): string;
export function cityKey(c: ClockCity | null | undefined): string | null;
export function cityKey(c: ClockCity | null | undefined) {
  return c ? c.zone + ':' + Number(c.lat).toFixed(2) + ':' + Number(c.lng).toFixed(2) : null;
}

export function validCity(input: unknown) : ClockCity | null {
  if (!input || typeof input !== 'object') return null;
  const city: RawCity = input;
  if (!city || typeof city.name !== 'string' || !city.name.trim() ||
      city.name.length > 180 || typeof city.zone !== 'string') {
    return null;
  }

  const position = coordinate(city.lat, city.lng);
  if (!position) return null;

  try {
    new Intl.DateTimeFormat('en', { timeZone: city.zone }).format();
  } catch {
    return null;
  }

  return { ...position, name: city.name.trim(), zone: city.zone,...(typeof city.country==='string'&&/^[A-Z]{2}$/.test(city.country)?{country:city.country}:{}) };
}

function excludeCity(cities: ClockCity[], city: ClockCity | null) {
  const key = cityKey(city);
  return cities.filter(candidate => cityKey(candidate) !== key);
}

export function defaultPreferences() : ClockPreferences {
  const favorites = DEFAULT_FAVORITES.map(name => WORLD_CITIES.find(city => city.name === name)!);
  // A time zone tells us the device's local time, not its coordinates or city.
  return { home: null, favorites };
}

function sanitizeFavorites(rawFavorites: unknown[], home: ClockCity | null) {
  const seen = new Set([cityKey(home)]);
  const favorites: ClockCity[] = [];

  for (const raw of rawFavorites) {
    const city = validCity(raw);
    if (!city || seen.has(cityKey(city))) continue;

    seen.add(cityKey(city));
    favorites.push(city);
    if (favorites.length === MAX_SAVED_FAVORITES) break;
  }

  return favorites;
}

export function sanitizePreferences(input?: unknown) : ClockPreferences {
  const value: {home?: unknown; favorites?: unknown} | undefined = input && typeof input === 'object' ? input : undefined;
  const fallback = defaultPreferences();
  const home = validCity(value?.home);
  const rawFavorites = value?.favorites;
  const favorites = Array.isArray(rawFavorites)
    ? sanitizeFavorites(rawFavorites, home)
    : excludeCity(fallback.favorites, home);

  return { home, favorites };
}

export function updatePreferences(preferences: ClockPreferences, rawCity: unknown, action: ClockAction) {
  if (action === 'local') return { ...preferences, home: null };
  const city = validCity(rawCity);
  if (!city) return preferences;

  const key = cityKey(city);
  if (action === 'home') {
    return { ...preferences, home: city, favorites: excludeCity(preferences.favorites, city) };
  }
  if (action === 'remove') {
    return { ...preferences, favorites: excludeCity(preferences.favorites, city) };
  }

  const canAdd = action === 'add' &&
    preferences.favorites.length < availableFavoriteClocks(preferences) &&
    cityKey(preferences.home) !== key &&
    !preferences.favorites.some(favorite => cityKey(favorite) === key);

  return canAdd
    ? { ...preferences, favorites: [...preferences.favorites, city] }
    : preferences;
}

function geocodingCity(result: GeocodingResult) {
  return validCity({
    name: [result.name, result.admin1, result.country].filter(Boolean).join(', '),
    zone: result.timezone,
    country: result.country_code,
    lat: result.latitude,
    lng: result.longitude,
  });
}

export async function findClockCities(query: string, signal?: AbortSignal) : Promise<ClockCity[]> {
  const search = query.trim();
  if (!search) return [];

  const local = WORLD_CITIES.filter(city => city.name.toLowerCase().includes(search.toLowerCase()));
  if (local.length) return local;

  const {name,country,regions}=cityQueryParts(search);
  const rows=matchingCityRows(await lookupPublicCityRows(name,country,signal),country,regions);
  return rows.map(geocodingCity).filter((city): city is ClockCity => city !== null);
}

import { WORLD_CITIES } from './worldTime.mjs';
import { coordinate } from './mapData.mjs';

export interface ClockCity {name: string; zone: string; lat: number; lng: number}
export interface ClockPreferences {home: ClockCity; favorites: ClockCity[]}
export type ClockAction = 'add' | 'remove' | 'home';
type RawCity = Partial<Record<keyof ClockCity, unknown>>;
type GeocodingResult = {name?: unknown; admin1?: unknown; country?: unknown; timezone?: unknown; latitude?: unknown; longitude?: unknown};

export const MAX_FAVORITES = 3;
const MAX_SAVED_FAVORITES = 6; // Preserve older selections while limiting new additions.
export const CITY_STORAGE = 'wanderwhiz.clock.preferences.v1';

const DEFAULT_FAVORITES = ['London', 'Tokyo', 'New York'];
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

export const cityKey = (c: ClockCity) => c.zone + ':' + Number(c.lat).toFixed(2) + ':' + Number(c.lng).toFixed(2);

export function validCity(input: unknown): ClockCity | null {
  const city=input as RawCity | null | undefined;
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

  return { ...position, name: city.name.trim(), zone: city.zone };
}

function excludeCity(cities: ClockCity[], city: ClockCity) {
  const key = cityKey(city);
  return cities.filter(candidate => cityKey(candidate) !== key);
}

export function defaultPreferences(zone: string): ClockPreferences {
  const home = WORLD_CITIES.find(city => city.zone === zone) ||
    WORLD_CITIES.find(city => city.name === 'Melbourne')!;
  const favorites = DEFAULT_FAVORITES.map(name => WORLD_CITIES.find(city => city.name === name)!);

  return { home, favorites: excludeCity(favorites, home) };
}

function sanitizeFavorites(rawFavorites: unknown[], home: ClockCity) {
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

export function sanitizePreferences(input: unknown, zone: string): ClockPreferences {
  const value=input as {home?: unknown; favorites?: unknown} | null | undefined;
  const fallback = defaultPreferences(zone);
  const home = validCity(value?.home) || fallback.home;
  const favorites = Array.isArray(value?.favorites)
    ? sanitizeFavorites(value!.favorites, home)
    : excludeCity(fallback.favorites, home);

  return { home, favorites };
}

export function updatePreferences(preferences: ClockPreferences, rawCity: unknown, action: ClockAction) {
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
    preferences.favorites.length < MAX_FAVORITES &&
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
    lat: result.latitude,
    lng: result.longitude,
  });
}

export async function findClockCities(query: string, signal?: AbortSignal): Promise<ClockCity[]> {
  const search = query.trim();
  if (!search) return [];

  const local = WORLD_CITIES.filter(city => city.name.toLowerCase().includes(search.toLowerCase()));
  if (local.length) return local;

  const url = new URL(GEOCODING_URL);
  url.searchParams.set('name', search);
  url.searchParams.set('count', '8');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('City search is temporarily unavailable.');

  const data = await response.json() as {results?: GeocodingResult[]};
  return (data.results || []).map(geocodingCity).filter((city): city is ClockCity => Boolean(city));
}

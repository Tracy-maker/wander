import { WORLD_CITIES } from './worldTime.mjs';
import { coordinate } from './mapData.mjs';
import {cityQueryParts,lookupPublicCityRows,matchingCityRows,mergeCityChoices,normalizedCityText,starterCatalogueCountryForZone,type CityProviderRow} from './globalCityLookup.ts';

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

// Validating the same named timezone across saved cities and autocomplete
// results should not repeatedly allocate native formatters on mobile Safari.
const checkedZones = new Map<string,boolean>();
function isSupportedZone(zone:string){
  if(zone.length>180)return false;
  if(checkedZones.has(zone))return checkedZones.get(zone)!;
  let valid=true;
  try{new Intl.DateTimeFormat('en',{timeZone:zone}).format();}catch{valid=false;}
  if(checkedZones.size>=128)checkedZones.delete(checkedZones.keys().next().value!);
  checkedZones.set(zone,valid);
  return valid;
}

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

  if(!isSupportedZone(city.zone))return null;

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

  const {name,country,regions}=cityQueryParts(search);
  // The built-in globe has no full administrative metadata; qualified region
  // lookups must never resolve to an unrelated city using a timezone alone.
  const local=!regions.length?WORLD_CITIES.filter(city=>(!country||starterCatalogueCountryForZone(city.zone)===country)&&
   (country?normalizedCityText(city.name)===normalizedCityText(name):normalizedCityText(city.name).includes(normalizedCityText(name)))).map(city=>({...city,country:starterCatalogueCountryForZone(city.zone)||undefined})):[];
  try{
   const rows=matchingCityRows(await lookupPublicCityRows(name,country,signal),country,regions);
   const remote=rows.map(geocodingCity).filter((city): city is ClockCity => city !== null);
   return mergeCityChoices<ClockCity>(remote,local,c=>c.name,c=>c.country,name);
  }catch(error){signal?.throwIfAborted();if(local.length)return local;throw error;}

}

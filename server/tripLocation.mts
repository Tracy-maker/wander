import {providerJson} from './provider-reliability.mjs';
import {coordinate} from '../src/utils/mapData.mjs';
import {currencyForCountry} from '../src/utils/tripCurrency.mjs';
type LocationQuery = {lat?: unknown; lng?: unknown};
type LocationHeaders = Record<string, unknown>;
type LocationResult = {
 country: string | null;
 currency: string | null;
 source: 'approximate network location' | 'device location' | null;
 lat?: number;
 lng?: number;
 label?: string;
 degraded?: true;
};
type ReverseLocation = {features?: {properties?: {countrycode?: unknown}}[]};
export async function tripLocation(q: LocationQuery={},headers: LocationHeaders={},fetchImpl: typeof fetch=fetch): Promise<LocationResult>{
 const point=coordinate(q.lat,q.lng);
 if(!point){
  const country=String(headers['x-vercel-ip-country']||'').toUpperCase(),currency=currencyForCountry(country);
  const network=coordinate(headers['x-vercel-ip-latitude'],headers['x-vercel-ip-longitude']);let city=String(headers['x-vercel-ip-city']||'');try{city=decodeURIComponent(city);}catch{}return {country:currency?country:null,currency,source:currency?'approximate network location':null,...(network&&city?{...network,label:city+', '+country}: {})};
 }
 const params=new URLSearchParams({lat:point.lat.toFixed(3),lon:point.lng.toFixed(3),limit:'1',lang:'en'});
 try {
  const data=await providerJson<ReverseLocation>('https://photon.komoot.io/reverse?'+params,
   {headers:{'User-Agent':'WanderWhiz/1.0 (local travel currency)'}}, {fetchImpl, timeoutMs:7000});
  const country=String(data.features?.[0]?.properties?.countrycode||'').toUpperCase(),currency=currencyForCountry(country);
  return {country:currency?country:null,currency,source:currency?'device location':null};
 } catch {
  // Don't silently write spending in a currency inferred from the visitor's VPN/network.
  return {country:null, currency:null, source:null, degraded:true};
 }
}

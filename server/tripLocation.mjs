import {coordinate} from '../src/utils/mapData.mjs';
import {currencyForCountry} from '../src/utils/tripCurrency.mjs';
export async function tripLocation(q={},headers={},fetchImpl=fetch){
 const point=coordinate(q.lat,q.lng);
 if(!point){
  const country=String(headers['x-vercel-ip-country']||'').toUpperCase(),currency=currencyForCountry(country);
  const network=coordinate(headers['x-vercel-ip-latitude'],headers['x-vercel-ip-longitude']);let city=String(headers['x-vercel-ip-city']||'');try{city=decodeURIComponent(city);}catch{}return {country:currency?country:null,currency,source:currency?'approximate network location':null,...(network&&city?{...network,label:city+', '+country}: {})};
 }
 const params=new URLSearchParams({lat:point.lat.toFixed(3),lon:point.lng.toFixed(3),limit:'1',lang:'en'});
 const response=await fetchImpl('https://photon.komoot.io/reverse?'+params,{headers:{'User-Agent':'WanderWhiz/1.0 (local travel currency)'},signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error('Location lookup unavailable');
 const data=await response.json(),country=String(data.features?.[0]?.properties?.countrycode||'').toUpperCase(),currency=currencyForCountry(country);
 return {country:currency?country:null,currency,source:currency?'device location':null};
}

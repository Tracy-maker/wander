import {createContext} from 'react';
import type {ClockCity} from '../../utils/cityPreferences.mjs';
import type {Location} from 'react-router-dom';
import type {SearchLocation} from '../../utils/mapProviders.mjs';
import type {fetchWeather} from '../../utils/travelWeather.ts';

export type CurrencyLocationState='idle'|'device'|'country'|'local'|'blocked'|'device-unavailable'|'country-unavailable';
type WeatherLocation=SearchLocation&{deviceLocation?:boolean};
type WeatherResume={
 search:string;
 location:WeatherLocation|null;
 forecast:Awaited<ReturnType<typeof fetchWeather>>|null;
 fetchedAt:number;
 tripDate:string|null;
 tripReturn:string|null;
 localCityName:string;
 permissionDenied:boolean;
 query:string;
};
export type TravelEssentialsVisit={
 weather?:WeatherResume;
 weatherRoute?:Pick<Location,'pathname'|'search'|'hash'|'state'>;
 currency?:{amount:string;pair:{from:string;to:string};locationState:CurrencyLocationState};
 clockSelection?:string|null;
 clockLocalCity?:ClockCity|null;
 clockWeather?:Map<string,{current:Awaited<ReturnType<typeof fetchWeather>>['current'];fetchedAt:number}>;
};

// Ephemeral only, scoped to the current visit. Never written to storage or sent to a service.
export const TravelEssentialsVisitContext=createContext<TravelEssentialsVisit|null>(null);

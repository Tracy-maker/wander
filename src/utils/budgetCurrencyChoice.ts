import {destinationCountry,tripCityLabel} from './itineraryDestination.ts';
import {currencyForCountry,LOCAL_CURRENCIES} from './tripCurrency.mjs';

export function supportedBudgetCurrency(value:unknown):string{
 return typeof value==='string'&&LOCAL_CURRENCIES.includes(value)?value:'';
}
export function originBudgetCurrency(departure:string):string{
 const confirmed=tripCityLabel(departure);
 return confirmed?currencyForCountry(destinationCountry(confirmed))??'':'';
}
// An explicit selection (including a legacy unsupported value) is never
// silently reinterpreted as the currency of a newly entered country.
export function selectedBudgetCurrency(selection:string,origin:string):string{
 return selection?supportedBudgetCurrency(selection):originBudgetCurrency(origin);
}
export function deviceBudgetCurrency(value:unknown):string{
 if(!value||typeof value!=='object')return '';
 const row=value as {country?:unknown;currency?:unknown;source?:unknown};
 const code=supportedBudgetCurrency(row.currency);
 return row.source==='device location'&&code&&currencyForCountry(row.country)===code?code:'';
}

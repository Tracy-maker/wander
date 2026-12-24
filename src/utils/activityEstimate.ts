import type {ItineraryActivity} from './pipItinerary.mjs';

type Estimate = Pick<ItineraryActivity,'estimate'|'optionalUnpaidEstimateCurrency'>;

/** Older plans use the saved trip currency by default. An explicit currency
 * on an imported optional estimate is evidence that it cannot be summed as
 * the trip currency; do not silently change it or invent an exchange rate. */
export function foreignActivityEstimate(stop:Estimate,currency:string):boolean {
 return stop.estimate!==null&&typeof stop.optionalUnpaidEstimateCurrency==='string'&&stop.optionalUnpaidEstimateCurrency!==currency;
}
export function sameCurrencyActivityEstimate(stop:Estimate,currency:string):number|null {
 return !foreignActivityEstimate(stop,currency)&&typeof stop.estimate==='number'&&Number.isFinite(stop.estimate)&&stop.estimate>=0?stop.estimate:null;
}

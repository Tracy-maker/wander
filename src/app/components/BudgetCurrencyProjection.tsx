import {useEffect,useState} from 'react';
import {countryCodeForName} from '../../utils/eventCities.mjs';
import {destinationCountry,exactDestinationCity} from '../../utils/itineraryDestination';
import {currencyForCountry,formatReferenceCurrency} from '../../utils/tripCurrency.mjs';
import {loadExchangeRates,convertAmount,isOldReferenceRate,type RateSnapshot} from '../../utils/exchangeRates.mjs';

type QuoteInput={amount:number;currency:string;destination:string;country?:string;enabled?:boolean};
export function useBudgetCurrencyQuote({amount,currency,destination,country,enabled=true}:QuoteInput){
 const target=currencyForCountry(country||destinationCountry(destination)||exactDestinationCity(destination)?.country||countryCodeForName(destination));
 const [snapshot,setSnapshot]=useState<RateSnapshot|null>(null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 const active=Boolean(enabled&&target&&target!==currency&&Number.isFinite(amount)&&amount>0);
 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();setFailed(false);
  void loadExchangeRates(controller.signal).then(value=>{if(!controller.signal.aborted)setSnapshot(value);},()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>controller.abort();
 },[active,target,currency,retry]);
 return {target,snapshot,failed,retry:()=>setRetry(x=>x+1)};
}
export type BudgetCurrencyQuote=ReturnType<typeof useBudgetCurrencyQuote>;
export default function BudgetCurrencyProjection({amount,currency,destination,country,quote}:QuoteInput & {quote?:BudgetCurrencyQuote}){
 const local=useBudgetCurrencyQuote({amount,currency,destination,country,enabled:!quote}),{target,snapshot,failed,retry}=quote??local;
 if(!Number.isFinite(amount)||amount<=0)return null;
 if(!target)return <p className="ww-small">Local currency not confirmed for this destination. Your {currency} budget stays unchanged.</p>;
 if(target===currency)return null;
 const conversion=convertAmount(snapshot?.rates,amount,currency,target);
 return <div className="ww-small" aria-label="Destination currency budget" aria-live="polite">
  <p>{formatReferenceCurrency(amount,currency)} {conversion&&snapshot?<><strong>≈ {formatReferenceCurrency(conversion.total,target)}</strong><br/>Planning estimate · 1 {currency} ≈ {conversion.rate.toLocaleString('en-AU',{maximumSignificantDigits:7})} {target}. Reference rates: ExchangeRate-API · {new Date(snapshot.updated).toISOString().slice(0,16).replace('T',' ')} UTC{isOldReferenceRate(snapshot)?' · older than 48 hours':''}. Not a payment rate.</>:failed?<> · Destination exchange rate unavailable. <button type="button" className="ww-secondary" onClick={retry}>Retry</button></>:snapshot?' · Rate unavailable for '+target+'.':' · Loading destination exchange rate…'}</p>
 </div>;
}

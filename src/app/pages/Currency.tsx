import ServiceNotice from '../components/ServiceNotice';
import CurrencyTrend from '../components/CurrencyTrend';
import LocationRecovery from '../components/LocationRecovery';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FiCheck, FiChevronDown, FiRepeat } from 'react-icons/fi';
import { Link,useLocation } from 'react-router-dom';
import { COUNTRY_CODES, LOCAL_CURRENCIES, currencyForCountry } from '../../utils/tripCurrency.mjs';
import { convertAmount, loadExchangeRates, readAmount } from '../../utils/exchangeRates.mjs';
import { coordinate } from '../../utils/mapData.mjs';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import './Currency.css';

import type {DeviceLocationError} from '../../utils/deviceLocation.mjs';
import type { RateSnapshot } from '../../utils/exchangeRates.mjs';
const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'currency' }) : null;
const amountFormat = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 6 });
const rateFormat = new Intl.NumberFormat('en-AU', { maximumSignificantDigits: 6 });
const dateFormat = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const formatMoney = (amount: number, currency: string) => new Intl.NumberFormat('en-AU', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount);
const quickPairs = [['AUD', 'USD'], ['CNY', 'USD'], ['CAD', 'USD'], ['RUB', 'AUD'], ['KRW', 'AUD'], ['INR', 'AUD'], ['AUD', 'JPY'], ['USD', 'EUR']];
const currencyName = (code: string) => names?.of(code) ?? code;
const regions = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const searchText = new Map<string | null, string>();
for (const code of COUNTRY_CODES) {
  const currency = currencyForCountry(code);
  searchText.set(currency, (searchText.get(currency) ?? '') + ' ' + (regions?.of(code) ?? code));
}

const searchAliases: Record<string,string> = { KRW: ' Korea South Korea 한국 대한민국 韩元', INR: ' India Bharat भारत 印度卢比', RUB: ' Russia Россия 俄罗斯卢布', AUD: ' Australia 澳元 澳大利亚', JPY: ' Japan 日本 日元', CNY: ' China 中国 人民币' };
const matchesCurrency = (code: string, needle: string) => (code + ' ' + currencyName(code) + (searchText.get(code) ?? '') + (searchAliases[code] ?? '')).toLocaleLowerCase('en').includes(needle);

interface PickerProps {
  label: string;
  value: string;
  currencies: string[];
  onSelect: (code: string) => void;
  triggerRef?: React.RefObject<HTMLButtonElement>;
}
function CurrencyPicker({ label, value, currencies, onSelect, triggerRef }: PickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const innerTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? innerTrigger;
  const search = useRef<HTMLInputElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);
  const needle = query.trim().toLocaleLowerCase('en');
  const matches = currencies.filter(code => matchesCurrency(code, needle));

  useEffect(() => {
    if (!open) return undefined;
    search.current?.focus();
    function closeOutside(event: PointerEvent) {
      if (!root.current?.contains((event.target as Node | null))) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus();
  }
  function pick(code: string) {
    onSelect(code);
    closeAndFocus();
  }

  return <div className="ww-currency-picker" ref={root} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeAndFocus();
    }
  }}>
    <span id={id + '-label'}>{label}</span>
    <button type="button" className="ww-currency-trigger" ref={trigger}
      aria-labelledby={id + '-label ' + id + '-value'} aria-expanded={open} aria-controls={id + '-popup'}
      onClick={() => { setQuery(''); setOpen(!open); }}>
      <span id={id + '-value'} className={value ? undefined : 'ww-currency-trigger-empty'} aria-label={value ? value + ' · ' + currencyName(value) : 'Choose currency'}>{value ? <><strong>{value}</strong><span className="ww-currency-trigger-name"> · {currencyName(value)}</span></> : <>Choose<span className="ww-currency-trigger-name"> currency</span></>}</span>
      <FiChevronDown aria-hidden="true" />
    </button>
    <div className="ww-currency-popover" id={id + '-popup'} hidden={!open}>
      {open && <>
        <input ref={search} type="search" maxLength={50} value={query} placeholder="Country, currency or code"
          aria-label={'Search ' + label.toLowerCase() + ' currencies'} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || matches.length === 0) return;
            if (event.key === 'ArrowDown') { event.preventDefault(); firstOption.current?.focus(); }
            if (event.key === 'Enter') { event.preventDefault(); pick(matches[0]); }
          }} />
        {matches.length ? <ul className="ww-currency-options">{matches.map((code, index) =>
          <li key={code}><button type="button" ref={index === 0 ? firstOption : null} onClick={() => pick(code)}
            aria-current={code === value ? 'true' : undefined}><strong>{code}</strong><span>{currencyName(code)}</span>
            {code === value && <FiCheck aria-label="Selected" />}</button></li>
        )}</ul> : <p className="ww-currency-no-results" role="status">No matching currencies.</p>}
      </>}
    </div>
  </div>;
}

export default function Currency() {
  const route=useLocation();
  const reference=route.state?.budgetReference as {from?:unknown;to?:unknown;amount?:unknown}|undefined;
  const requestedFrom=typeof reference?.from==='string'&&LOCAL_CURRENCIES.includes(reference.from)?reference.from:'';
  const requestedTo=typeof reference?.to==='string'&&LOCAL_CURRENCIES.includes(reference.to)?reference.to:'USD';
  const requestedAmount=readAmount(reference?.amount);
  const [amount, setAmount] = useState(requestedFrom&&requestedAmount!==null?String(requestedAmount):'100');
  const [pair, setPair] = useState<{from: string; to: string}>({ from: requestedFrom, to: requestedFrom?requestedTo:'USD' });
  const [locating, setLocating] = useState(false);
  const [usingLocalCurrency, setUsingLocalCurrency] = useState(false);
  const manualSource = useRef(Boolean(requestedFrom));
  const fromPicker = useRef<HTMLButtonElement>(null);
  const [locationUnavailable,setLocationUnavailable]=useState<'blocked'|'unavailable'|null>(null);
  const locationRequest=useRef<AbortController|null>(null);
  const locateCurrency=useCallback(()=>{
    locationRequest.current?.abort();
    const controller=new AbortController();
    locationRequest.current=controller;
    manualSource.current=false;
    setLocating(true);
    setLocationUnavailable(null);
    setUsingLocalCurrency(false);
    const active=()=>!controller.signal.aborted&&!manualSource.current&&locationRequest.current===controller;
    const finish=(success: boolean,error?: DeviceLocationError)=>{
      if(locationRequest.current!==controller||manualSource.current)return;
      setLocating(false);
      setLocationUnavailable(success?null:error?.code===1?'blocked':'unavailable');
    };
    requestDeviceLocation(navigator.geolocation,{enableHighAccuracy:false,maximumAge:60_000,timeout:6_500},async position=>{
      const point=coordinate(position.coords.latitude,position.coords.longitude);
      if(!point)return finish(false);
      const params=new URLSearchParams({lat:point.lat.toFixed(3),lng:point.lng.toFixed(3)});
      const timer=window.setTimeout(()=>controller.abort(),8_000);
      let selected=false;
      try{
        const response=await fetch('/api/trip-location?'+params,{signal:controller.signal});
        if(!response.ok)return;
        const data: {source?: unknown; currency?: unknown} = await response.json();
        if(active()&&data.source==='device location'&&typeof data.currency==='string'&&LOCAL_CURRENCIES.includes(data.currency)){
          const currency = data.currency;
          setPair(previous=>({...previous,from:currency}));
          setUsingLocalCurrency(true);
          selected=true;
        }
      }catch{}finally{
        window.clearTimeout(timer);
        finish(selected);
      }
    },error=>finish(false,error),active);
  },[]);
  useEffect(()=>{
    if(!requestedFrom)locateCurrency();
    else{setPair({from:requestedFrom,to:requestedTo});if(requestedAmount!==null)setAmount(String(requestedAmount));}
    return ()=>{
      const controller=locationRequest.current;
      locationRequest.current=null;
      controller?.abort();
    };
  },[locateCurrency,requestedAmount,requestedFrom,requestedTo]);

  function choosePair(update: React.SetStateAction<{from: string; to: string}>) {
    manualSource.current = true;
    locationRequest.current?.abort();
    setLocationUnavailable(null);
    setUsingLocalCurrency(false);
    setLocating(false);
    setPair(update);
  }
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{snapshot: RateSnapshot | null; failed: boolean}>({ snapshot: null, failed: false });

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    const timer = window.setTimeout(() => controller.abort(), 8_000);
    loadExchangeRates(controller.signal)
      .then(snapshot => { if (mounted) setState({ snapshot, failed: false }); })
      .catch(() => { if (mounted) setState({ snapshot: null, failed: true }); })
      .finally(() => window.clearTimeout(timer));
    return () => {
      mounted = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const { from, to } = pair;
  const { snapshot, failed } = state;
  const available = snapshot ? Object.keys(snapshot.rates) : LOCAL_CURRENCIES;
  const currencies = Array.from(new Set([...available, from, to].filter(Boolean))).sort();
  const supportedPairs = snapshot ? quickPairs.filter(([left, right]) => snapshot.rates[left] && snapshot.rates[right]) : [];
  const invalidAmount = amount.trim() !== '' && readAmount(amount) === null;
  const result = snapshot && convertAmount(snapshot.rates, amount, from, to);
  const stale = snapshot && Date.now() - snapshot.updated > 48 * 3_600_000;

  return <main className="ww-page ww-currency"><div className="ww-shell ww-currency-shell">
    <header className="ww-heading"><div>
      <span className="ww-kicker">TRAVEL MONEY</span>
      <h1>Currency converter</h1>
      <p>Choose the money you have and the currency you want to get.</p>
    </div></header>

    <section className="ww-panel ww-currency-panel" aria-label="Currency conversion">
      <div className="ww-currency-fields">
        <label>Amount <input id="ww-currency-amount" value={amount} onChange={event => setAmount(event.target.value)}
          inputMode="decimal" maxLength={20} aria-invalid={invalidAmount || undefined} aria-describedby={invalidAmount ? 'ww-currency-amount-error' : undefined} /></label>
        <CurrencyPicker triggerRef={fromPicker} label="From" value={from} currencies={currencies} onSelect={code => choosePair(previous => ({ ...previous, from: code }))} />
        <button type="button" className="ww-secondary ww-currency-swap" aria-label="Swap currencies" disabled={!from || !to} onClick={() => choosePair(previous => ({ from: previous.to, to: previous.from }))}>
          <FiRepeat aria-hidden="true" />
        </button>
        <CurrencyPicker label="To" value={to} currencies={currencies} onSelect={code => setPair(previous => ({ ...previous, to: code }))} />
      </div>
      {locating && <p className="ww-currency-meta" role="status">Looking up your local currency…</p>}
      {locationUnavailable&&<LocationRecovery blocked={locationUnavailable==='blocked'} locating={false} purpose="Use your location to set your local currency, or choose one yourself." onLocate={locateCurrency} onManual={()=>{const picker=fromPicker.current;if(picker?.getAttribute('aria-expanded')==='false')picker.click();}} manualLabel="Choose a currency"/>}
      {usingLocalCurrency && <p className="ww-currency-meta">From is set to your local currency. You can change either currency.</p>}
      {invalidAmount && <p id="ww-currency-amount-error" className="ww-currency-error">Enter a positive amount or zero, without commas.</p>}

      {failed?<ServiceNotice kind="unavailable" title="Exchange rates are temporarily unavailable."
        message="Your amount and currencies are still selected." onRetry={()=>{
          setState({snapshot:null,failed:false});setAttempt(value=>value+1);
        }}/>:<div className="ww-currency-result" role="status" aria-live="polite" aria-atomic="true">
        {result ? <>
          <span>Estimated value of {amountFormat.format(result.amount)} {from}</span>
          <strong data-testid="currency-total">{formatMoney(result.total, to)}</strong>
          <span>1 {from} ≈ {rateFormat.format(result.rate)} {to}</span>
        </> : !snapshot ? <p>Checking the latest available rates…</p>
          : !from || !to ? <p>{!from && !to ? 'Choose two currencies to see an estimate.' : !from ? 'Choose the currency you have.' : 'Choose the currency you want to get.'}</p>
          : amount.trim() === '' || invalidAmount ? <p>Enter an amount to see the estimate.</p>
          : <p>No rate is available for {from} to {to}. Please choose another currency.</p>}
      </div>}
      {snapshot && <p className="ww-currency-meta">{stale ? 'Older rate. Last updated' : 'Rates updated'}: {dateFormat.format(snapshot.updated)} UTC.</p>}

      {supportedPairs.length > 0 && <div className="ww-currency-pairs"><span>Quick picks</span>{supportedPairs.map(([left, right]) =>
        <button className="ww-secondary" type="button" key={left + right} onClick={() => choosePair({ from: left, to: right })}>{left} to {right}</button>
      )}</div>}
    </section>

    <CurrencyTrend from={from} to={to}/>

    <section className="ww-currency-notes" aria-label="About these rates">
      <p>These are estimates, not an offer to exchange money. Your bank, card or cash exchange may use a different rate, charge fees, or not accept a particular currency.</p>
      <p><a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a> · Updated daily · <Link to="/trip">Back to My Trip</Link></p>
    </section>
  </div></main>;
}

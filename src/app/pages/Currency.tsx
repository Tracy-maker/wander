import ScrollablePanel from '../components/ScrollablePanel';
import ServiceNotice from '../components/ServiceNotice';
import CurrencyTrend from '../components/CurrencyTrend';
import LocationRecovery from '../components/LocationRecovery';
import React, { useCallback, useContext, useLayoutEffect, useEffect, useId, useRef, useState } from 'react';
import {TravelEssentialsVisitContext,type CurrencyLocationState} from '../components/TravelEssentialsVisit';
import { FiArrowRight, FiCheck, FiChevronDown, FiClock, FiRepeat } from 'react-icons/fi';
import { Link,useLocation } from 'react-router-dom';
import { COUNTRY_CODES, LOCAL_CURRENCIES, currencyForCountry, formatReferenceCurrency } from '../../utils/tripCurrency.ts';
import { convertAmount, isOldReferenceRate, loadExchangeRates, readAmount } from '../../utils/exchangeRates.mjs';
import { coordinate } from '../../utils/mapData.mjs';
import {requestDeviceLocation} from '../../utils/deviceLocation.mjs';
import './Currency.css';

import type { RateSnapshot } from '../../utils/exchangeRates.mjs';
const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'currency' }) : null;
const amountFormat = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 6 });
const rateFormat = new Intl.NumberFormat('en-AU', { maximumSignificantDigits: 6 });
const dateFormat = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const quickPairs = [['AUD', 'USD'], ['CNY', 'USD'], ['CAD', 'USD'], ['RUB', 'AUD'], ['KRW', 'AUD'], ['INR', 'AUD'], ['AUD', 'JPY'], ['USD', 'EUR']];
const DEVICE_LOCATION_DEADLINE = 14_000;
const COUNTRY_LOOKUP_DEADLINE = 8_000;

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
  local?: boolean;
  value: string;
  currencies: string[];
  onSelect: (code: string) => void;
  triggerRef?: React.RefObject<HTMLButtonElement>;
}
function CurrencyPicker({ label, local, value, currencies, onSelect, triggerRef }: PickerProps) {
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
    <div className="ww-currency-field-label">
      <span id={id + '-label'}>{label}</span>
      {local && <span className="ww-currency-local" id={id + '-local'} role="status">Local</span>}
    </div>
    <button type="button" className="ww-currency-trigger" ref={trigger}
      aria-describedby={local ? id + '-local' : undefined}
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
        {matches.length ? <ScrollablePanel label={label+' currency options'} initialItems={5} resetKey={query} mobileOnly><ul className="ww-currency-options">{matches.map((code, index) =>
          <li data-scroll-item key={code}><button type="button" ref={index === 0 ? firstOption : null} onClick={() => pick(code)}
            aria-current={code === value ? 'true' : undefined}><strong>{code}</strong><span>{currencyName(code)}</span>
            {code === value && <FiCheck aria-label="Selected" />}</button></li>
        )}</ul></ScrollablePanel> : <p className="ww-currency-no-results" role="status">No matching currencies.</p>}
      </>}
    </div>
  </div>;
}

export default function Currency({switcher}: {switcher?: React.ReactNode}) {
  const route=useLocation();
  const reference=route.state?.budgetReference as {from?:unknown;to?:unknown;amount?:unknown}|undefined;
  const requestedFrom=typeof reference?.from==='string'&&LOCAL_CURRENCIES.includes(reference.from)?reference.from:'';
  const requestedTo=typeof reference?.to==='string'&&LOCAL_CURRENCIES.includes(reference.to)?reference.to:'USD';
  const requestedAmount=readAmount(reference?.amount);
  const visit=useContext(TravelEssentialsVisitContext);
  const restored=useRef(!requestedFrom?visit?.currency:undefined).current;
  const [amount, setAmount] = useState(requestedFrom&&requestedAmount!==null?String(requestedAmount):restored?.amount??'100');
  const [pair, setPair] = useState(restored?.pair??{from:requestedFrom,to:requestedFrom?requestedTo:'USD'});
  const [locationState, setLocationState] = useState<CurrencyLocationState>(restored?.locationState??'idle');
  useLayoutEffect(()=>{if(visit)visit.currency={amount,pair,locationState:locationState==='device'||locationState==='country'?'idle':locationState};},[visit,amount,pair,locationState]);
  const fromPicker = useRef<HTMLButtonElement>(null);
  const locationRequest = useRef<AbortController | null>(null);
  const cancelLocation = useCallback(() => {
    const controller = locationRequest.current;
    locationRequest.current = null;
    controller?.abort();
  }, []);
  const locateCurrency = useCallback(() => {
    cancelLocation();
    const controller = new AbortController();
    locationRequest.current = controller;
    setLocationState('device');
    const active = () => locationRequest.current === controller && !controller.signal.aborted;
    const finish = (outcome: 'local' | 'blocked' | 'device-unavailable' | 'country-unavailable') => {
      if (!active()) return;
      cancelLocation();
      setLocationState(outcome);
    };
    // A browser can wait on a permission prompt before starting its own GPS timeout.
    let deadline = window.setTimeout(() => finish('device-unavailable'), DEVICE_LOCATION_DEADLINE);
    controller.signal.addEventListener('abort', () => window.clearTimeout(deadline), {once: true});
    requestDeviceLocation(navigator.geolocation, {enableHighAccuracy: false, maximumAge: 60_000, timeout: 6_500}, async position => {
      const point = coordinate(position.coords.latitude, position.coords.longitude);
      if (!point) return finish('device-unavailable');
      window.clearTimeout(deadline);
      deadline = window.setTimeout(() => finish('country-unavailable'), COUNTRY_LOOKUP_DEADLINE);
      setLocationState('country');
      const params = new URLSearchParams({lat: point.lat.toFixed(3), lng: point.lng.toFixed(3)});
      try {
        const response = await fetch('/api/trip-location?' + params, {signal: controller.signal});
        if (!response.ok) return finish('country-unavailable');
        const data: {source?: unknown; currency?: unknown} = await response.json();
        if (!active()) return;
        if (data.source !== 'device location' || typeof data.currency !== 'string' || !LOCAL_CURRENCIES.includes(data.currency)) {
          return finish('country-unavailable');
        }
        const currency = data.currency;
        setPair(previous => ({...previous, from: currency}));
        finish('local');
      } catch {
        finish('country-unavailable');
      }
    }, error => finish(error.code === 1 ? 'blocked' : 'device-unavailable'), active);
  }, [cancelLocation]);
  useEffect(() => {
    if (!requestedFrom) {if(!restored)locateCurrency();}
    else {
      setLocationState('idle');
      setPair({from: requestedFrom, to: requestedTo});
      if (requestedAmount !== null) setAmount(String(requestedAmount));
    }
    return cancelLocation;
  }, [cancelLocation, locateCurrency, requestedAmount, requestedFrom, requestedTo, restored]);

  function choosePair(update: React.SetStateAction<{from: string; to: string}>) {
    cancelLocation();
    setLocationState('idle');
    setPair(update);
  }

  function chooseCurrencyManually() {
    cancelLocation();
    if (locationState === 'device' || locationState === 'country') setLocationState('idle');
    const picker = fromPicker.current;
    if (picker?.getAttribute('aria-expanded') === 'false') picker.click();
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
  const formattedTotal = result ? formatReferenceCurrency(result.total, to) : '';
  const stale = snapshot && isOldReferenceRate(snapshot);

  return <main className="ww-page ww-currency ww-essentials-page"><div className="ww-shell ww-currency-shell">
    {switcher}
    <header className="ww-heading"><div>
      <span className="ww-kicker">TRAVEL MONEY</span>
      <h1>Know what it’s worth.</h1>
      <p>Convert amounts and compare recent exchange rates before you travel.</p>
    </div></header>

    <div className="ww-currency-workspace">
    <section className="ww-currency-panel" aria-label="Currency conversion">
      <h2 className="sr-only">Convert currencies</h2>
      <div className="ww-currency-fields">
        <div className="ww-currency-side ww-currency-from">
          <CurrencyPicker triggerRef={fromPicker} label="From" local={locationState === 'local'} value={from} currencies={currencies} onSelect={code => choosePair(previous => ({ ...previous, from: code }))} />
          <label>Amount <input id="ww-currency-amount" value={amount} onChange={event => setAmount(event.target.value)}
            inputMode="decimal" maxLength={20} aria-invalid={invalidAmount || undefined} aria-describedby={invalidAmount ? 'ww-currency-amount-error' : undefined} /></label>
        </div>
        <button type="button" className="ww-secondary ww-currency-swap" aria-label="Swap currencies" disabled={!from || !to} onClick={() => choosePair(previous => ({ from: previous.to, to: previous.from }))}>
          <FiRepeat aria-hidden="true" />
        </button>
        <div className="ww-currency-side ww-currency-to">
          <CurrencyPicker label="To" value={to} currencies={currencies} onSelect={code => setPair(previous => ({ ...previous, to: code }))} />
          <span className="ww-currency-value-label">Estimated value</span>
          <div className="ww-currency-quote">
            <div className="ww-currency-result" role="status" aria-live="polite" aria-atomic="true">
              {result ? <>
                <span className="sr-only">Estimated value of {amountFormat.format(result.amount)} {from}</span>
                <strong data-testid="currency-total" style={{'--ww-quote-length': formattedTotal.length} as React.CSSProperties}>{formattedTotal}</strong>
                <span>1 {from} ≈ {rateFormat.format(result.rate)} {to}</span>
              </> : failed ? <p>Rate unavailable</p> : invalidAmount ? <p>Check the amount to see an estimate.</p> : !snapshot ? <p>Checking the latest available rates…</p>
                : !from || !to ? <p>{!from && !to ? 'Choose two currencies to see an estimate.' : !from ? 'Choose the currency you have.' : 'Choose the currency you want to get.'}</p>
                : amount.trim() === '' ? <p>Enter an amount to see the estimate.</p>
                : <p>No rate is available for {from} to {to}. Please choose another currency.</p>}
            </div>
            {snapshot && <p className="ww-currency-meta" data-stale={stale || undefined}>
              <FiClock aria-hidden="true" />
              <span>{stale ? 'Older rate. Last updated' : 'Rates updated'}: <time dateTime={new Date(snapshot.updated).toISOString()}>{dateFormat.format(snapshot.updated)} UTC</time></span>
            </p>}
          </div>
        </div>
      </div>
      {locationState !== 'idle' && locationState !== 'local' && <LocationRecovery compact
        blocked={locationState === 'blocked'} locating={locationState === 'device' || locationState === 'country'}
        failureTitle={locationState === 'device-unavailable' ? 'Couldn’t get your device location'
          : locationState === 'country-unavailable' ? 'Couldn’t find your local currency' : undefined}
        purpose={{
          device: 'If your browser asks, allow location access. You can also choose a currency now.',
          country: 'We have your device location and are checking which currency is used there.',
          blocked: '',
          'device-unavailable': 'Check your device’s location settings and try again, or choose a currency yourself.',
          'country-unavailable': 'Your device shared its location, but we couldn’t find a currency for it. Try again or choose one yourself.',
        }[locationState]}
        onLocate={locateCurrency} onManual={chooseCurrencyManually} manualLabel="Choose a currency"/>}
      {invalidAmount && <p id="ww-currency-amount-error" className="ww-currency-error" role="alert">
        {Number(amount) > 1_000_000_000_000 ? 'The maximum amount is 1,000,000,000,000.'
          : /^\d*\.\d{7,}$/.test(amount.trim()) ? 'Use up to 6 decimal places.'
          : 'Enter zero or a positive number without commas.'}
      </p>}

      {failed?<ServiceNotice kind="unavailable" compact title="Exchange rates are temporarily unavailable."
        message="Your amount and currencies are still selected." onRetry={()=>{
          setState({snapshot:null,failed:false});setAttempt(value=>value+1);
        }}/> : null}

      {supportedPairs.length > 0 && <div className="ww-currency-pairs" role="group" aria-labelledby="ww-currency-pairs-label">
        <p id="ww-currency-pairs-label">Quick picks</p>
        <div className="ww-currency-pairs-grid">{supportedPairs.map(([left, right]) =>
          <button type="button" key={left + right} aria-label={left + ' to ' + right} aria-pressed={from === left && to === right}
            onClick={() => choosePair({ from: left, to: right })}>
            {left}<FiArrowRight aria-hidden="true"/>{right}
          </button>
        )}</div>
      </div>}
    </section>

    <CurrencyTrend from={from} to={to}/>
    </div>

    <section className="ww-currency-notes" aria-label="About these rates">
      <p>These are estimates, not an offer to exchange money. Your bank, card or cash exchange may use a different rate, charge fees, or not accept a particular currency.</p>
      <p><a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a> · Updated daily · <Link to="/trip">Back to My Trip</Link></p>
    </section>
  </div></main>;
}

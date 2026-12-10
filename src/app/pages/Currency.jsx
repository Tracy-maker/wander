import React, { useEffect, useState } from 'react';
import { FiRepeat } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { COUNTRY_CODES, LOCAL_CURRENCIES, currencyForCountry } from '../../utils/tripCurrency.mjs';
import { convertAmount, loadExchangeRates, readAmount } from '../../utils/exchangeRates.mjs';
import './Currency.css';

const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'currency' }) : null;
const amountFormat = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 6 });
const rateFormat = new Intl.NumberFormat('en-AU', { maximumSignificantDigits: 6 });
const dateFormat = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const formatMoney = (amount, currency) => new Intl.NumberFormat('en-AU', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount);
const quickPairs = [['RUB', 'AUD'], ['KRW', 'AUD'], ['INR', 'AUD'], ['AUD', 'JPY'], ['USD', 'EUR']];
const currencyName = code => names?.of(code) ?? code;
const regions = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const searchText = new Map();
for (const code of COUNTRY_CODES) {
  const currency = currencyForCountry(code);
  searchText.set(currency, (searchText.get(currency) ?? '') + ' ' + (regions?.of(code) ?? code));
}

export default function Currency() {
  const [amount, setAmount] = useState('100');
  const [pair, setPair] = useState({ from: 'USD', to: 'AUD' });
  const [filter, setFilter] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ snapshot: null, failed: false });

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
  const needle = filter.trim().toLocaleLowerCase('en');
  const matches = available.filter(code => (code + ' ' + currencyName(code) + (searchText.get(code) ?? '')).toLocaleLowerCase('en').includes(needle));
  const currencies = Array.from(new Set([...matches, from, to])).sort();
  const options = currencies.map(code => <option key={code} value={code}>{code}{currencyName(code) !== code ? ' · ' + currencyName(code) : ''}</option>);
  const supportedPairs = snapshot ? quickPairs.filter(([left, right]) => snapshot.rates[left] && snapshot.rates[right]) : [];
  const invalidAmount = amount.trim() !== '' && readAmount(amount) === null;
  const result = snapshot && convertAmount(snapshot.rates, amount, from, to);
  const stale = snapshot && Date.now() - snapshot.updated > 48 * 3_600_000;

  return <main className="ww-page ww-currency"><div className="ww-shell ww-currency-shell">
    <header className="ww-heading"><div>
      <span className="ww-kicker">TRAVEL MONEY</span>
      <h1>Currency converter</h1>
      <p>See what your money is worth in another currency before you travel.</p>
    </div></header>

    <section className="ww-panel ww-currency-panel" aria-label="Currency conversion">
      <div className="ww-currency-filter">
        <label>Filter by country or currency <input value={filter} type="search" maxLength={50} placeholder="Try South Korea, won or KRW" onChange={event => setFilter(event.target.value)} /></label>
        {needle && <p role="status">{matches.length === 0 ? 'No matching currencies. Your current selections are still shown.' : matches.length + (matches.length === 1 ? ' matching currency' : ' matching currencies')}</p>}
      </div>
      <div className="ww-currency-fields">
        <label>Amount <input id="ww-currency-amount" value={amount} onChange={event => setAmount(event.target.value)}
          inputMode="decimal" maxLength={20} aria-invalid={invalidAmount || undefined} aria-describedby={invalidAmount ? 'ww-currency-amount-error' : undefined} /></label>
        <label>From <select value={from} onChange={event => setPair({ from: event.target.value, to })}>{options}</select></label>
        <button type="button" className="ww-secondary ww-currency-swap" aria-label="Swap currencies" onClick={() => setPair({ from: to, to: from })}>
          <FiRepeat aria-hidden="true" />
        </button>
        <label>To <select value={to} onChange={event => setPair({ from, to: event.target.value })}>{options}</select></label>
      </div>
      {invalidAmount && <p id="ww-currency-amount-error" className="ww-currency-error">Enter a positive amount or zero, without commas.</p>}

      <div className="ww-currency-result" role="status" aria-live="polite" aria-atomic="true">
        {result ? <>
          <span>Estimated value of {amountFormat.format(result.amount)} {from}</span>
          <strong data-testid="currency-total">{formatMoney(result.total, to)}</strong>
          <span>1 {from} ≈ {rateFormat.format(result.rate)} {to}</span>
        </> : failed ? <p>Exchange rates are temporarily unavailable.</p>
          : !snapshot ? <p>Checking the latest available rates…</p>
          : amount.trim() === '' || invalidAmount ? <p>Enter an amount to see the estimate.</p>
          : <p>No rate is available for {from} to {to}. Please choose another currency.</p>}
      </div>
      {failed && <button className="ww-secondary ww-currency-retry" type="button" onClick={() => {
        setState({ snapshot: null, failed: false }); setAttempt(value => value + 1);
      }}>Try again</button>}
      {snapshot && <p className="ww-currency-meta">{stale ? 'Older rate. Last updated' : 'Rates updated'}: {dateFormat.format(snapshot.updated)} UTC.</p>}

      {supportedPairs.length > 0 && <div className="ww-currency-pairs"><span>Quick picks</span>{supportedPairs.map(([left, right]) =>
        <button className="ww-secondary" type="button" key={left + right} onClick={() => { setFilter(''); setPair({ from: left, to: right }); }}>{left} to {right}</button>
      )}</div>}
    </section>

    <section className="ww-currency-notes" aria-label="About these rates">
      <p>These are estimates, not an offer to exchange money. Your bank, card or cash exchange may use a different rate, charge fees, or not accept a particular currency.</p>
      <p><a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a> · Updated daily · <Link to="/trip">Back to My Trip</Link></p>
    </section>
  </div></main>;
}

const ratesUrl = 'https://open.er-api.com/v6/latest/USD';
const hour = 3_600_000;
let cached;

const isRate = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function normalizeRates(data, now = Date.now()) {
  if (data?.result !== 'success' || data.base_code !== 'USD' || data.rates?.USD !== 1) {
    throw new Error('Invalid exchange rates');
  }
  const updated = data.time_last_update_unix * 1000;
  if (!Number.isFinite(updated) || updated <= 0 || updated > now + 300_000) {
    throw new Error('Invalid exchange rate date');
  }
  const rates = Object.fromEntries(Object.entries(data.rates).filter(([code, rate]) => /^[A-Z]{3}$/.test(code) && isRate(rate)));
  if (Object.keys(rates).length < 2) throw new Error('No exchange rates available');
  const nextUpdate = data.time_next_update_unix * 1000;
  return { rates, updated, expires: Number.isFinite(nextUpdate) && nextUpdate > now ? Math.min(nextUpdate, now + 25 * hour) : now + hour };
}

export async function loadExchangeRates(signal, fetchImpl = fetch) {
  if (cached?.expires > Date.now()) return cached;
  // This URL is fixed. No user-selected currency, amount, or app data is sent.
  const response = await fetchImpl(ratesUrl, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Exchange rates are unavailable');
  const data = normalizeRates(await response.json());
  cached = data;
  return data;
}

export function readAmount(input) {
  const value = String(input).trim();
  if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000_000 ? amount : null;
}

export function convertAmount(rates, raw, from, to) {
  const amount = readAmount(raw);
  if (amount === null || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return null;
  const first = rates?.[from], second = rates?.[to];
  if (!isRate(first) || !isRate(second)) return null;
  const rate = second / first;
  const total = amount * rate;
  return Number.isFinite(rate) && Number.isFinite(total) ? { amount, rate, total } : null;
}

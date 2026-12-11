const dayMs = 86400000;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const code = /^[A-Z]{3}$/;
const keyDay = value => value.toISOString().slice(0, 10);

export function weekDates(now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Array.from({length: 7}, (_, i) => keyDay(new Date(today - (6 - i) * dayMs)));
}

export function weeklyQuotes(rows, from, to, days) {
  if (!Array.isArray(rows)) throw new TypeError('Unexpected historical rate data');
  const quotes = new Map();
  for (const row of rows) {
    if (row && row.base === from && row.quote === to && isoDay.test(row.date) && days.includes(row.date) &&
        Number.isFinite(row.rate) && row.rate > 0) quotes.set(row.date, row.rate);
  }
  return days.map(date => ({date, rate: quotes.get(date) ?? null}));
}

export function trendSummary(rows) {
  const present = rows.filter(row => row.rate !== null);
  const latest = present.at(-1), previous = present.at(-2);
  const values = present.map(p => p.rate);
  return {latest, previous, low: values.length ? Math.min(...values) : null,
    high: values.length ? Math.max(...values) : null,
    change: previous ? (latest.rate / previous.rate - 1) * 100 : null};
}

const historyCache = new Map();
export async function loadWeeklyQuotes(from, to, days, signal, request = fetch) {
  if (!code.test(from) || !code.test(to) || from === to) return [];
  const query = new URLSearchParams({base: from, quotes: to, from: days[0], to: days.at(-1)});
  const key = query.toString(), cached = historyCache.get(key);
  if (cached && Date.now() < cached.expires) return cached.quotes;
  const response = await request('https://api.frankfurter.dev/v2/rates?' + key, {signal, credentials:'omit', referrerPolicy:'no-referrer'});
  if (response.status === 404 || response.status === 422) return weeklyQuotes([], from, to, days);
  if (!response.ok) throw new Error('Historical exchange rates are unavailable');
  const quotes = weeklyQuotes(await response.json(), from, to, days);
  if (!signal?.aborted) {
    if (historyCache.size >= 30) historyCache.delete(historyCache.keys().next().value);
    historyCache.set(key, {quotes, expires: Date.now() + 300000});
  }
  return quotes;
}

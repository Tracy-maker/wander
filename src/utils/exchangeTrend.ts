export interface DailyQuote {date: string; rate: number | null}
interface QuotedDay extends DailyQuote {rate: number}

const dayMs = 86400000;
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const code = /^[A-Z]{3}$/;
const keyDay = (value: Date) => value.toISOString().slice(0, 10);

export function weekDates(now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Array.from({length: 7}, (_, i) => keyDay(new Date(today - (6 - i) * dayMs)));
}

export function weeklyQuotes(rows: unknown, from: string, to: string, days: readonly string[]): DailyQuote[] {
  if (!Array.isArray(rows)) throw new TypeError('Unexpected historical rate data');
  const quotes = new Map<string, number>();
  for (const row of rows as (Partial<Record<'date' | 'base' | 'quote' | 'rate', unknown>> | null)[]) {
    if (row && row.base === from && row.quote === to && typeof row.date === 'string' && isoDay.test(row.date) && days.includes(row.date) &&
        typeof row.rate === 'number' && Number.isFinite(row.rate) && row.rate > 0) quotes.set(row.date, row.rate);
  }
  return days.map(date => ({date, rate: quotes.get(date) ?? null}));
}

export function trendSummary(rows: readonly DailyQuote[]) {
  const present = rows.filter((row): row is QuotedDay => row.rate !== null);
  const latest = present.at(-1), previous = present.at(-2);
  const values = present.map(p => p.rate);
  return {latest, previous, low: values.length ? Math.min(...values) : null,
    high: values.length ? Math.max(...values) : null,
    change: latest && previous ? (latest.rate / previous.rate - 1) * 100 : null};
}

const historyCache = new Map<string, {quotes: DailyQuote[]; expires: number}>();
export async function loadWeeklyQuotes(from: string, to: string, days: readonly string[], signal?: AbortSignal, request = fetch): Promise<DailyQuote[]> {
  if (!code.test(from) || !code.test(to) || from === to) return [];
  const query = new URLSearchParams({base: from, quotes: to, from: days[0], to: days[days.length - 1]});
  const key = query.toString(), cached = historyCache.get(key);
  if (cached && Date.now() < cached.expires) return cached.quotes;
  const response = await request('https://api.frankfurter.dev/v2/rates?' + key, {signal, credentials:'omit', referrerPolicy:'no-referrer'});
  if (response.status === 404 || response.status === 422) return weeklyQuotes([], from, to, days);
  if (!response.ok) throw new Error('Historical exchange rates are unavailable');
  const quotes = weeklyQuotes(await response.json(), from, to, days);
  if (!signal?.aborted) {
    if (historyCache.size >= 30) historyCache.delete(historyCache.keys().next().value!);
    historyCache.set(key, {quotes, expires: Date.now() + 300000});
  }
  return quotes;
}

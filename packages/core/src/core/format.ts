// @ts-nocheck
import { addDays, toDate, weekNumber } from './timeUtils';

const cache = new Map();

function intl(locale, options) {
  const key = `${locale}|${JSON.stringify(options)}`;
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat(locale === 'default' ? undefined : locale, options));
  return cache.get(key);
}

/**
 * `format` is an Intl.DateTimeFormat options object, plus `omitZeroMinute`, `omitCommas`,
 * `meridiem: false` and `week: 'short' | 'long' | 'numeric'`; or a function receiving { date, start, end }.
 */
export function formatDate(date, format, locale = 'default', context = {}) {
  const d = toDate(date);
  if (typeof format === 'function') return String(format({ date: d, start: d, end: null, localeCodes: [locale], ...context }));
  const { omitZeroMinute, omitCommas, meridiem, week, separator, isEndExclusive, locale: own, ...options } = format || {};
  const code = own || locale;
  if (week) {
    const n = weekNumber(d, context.weekMode, context.firstDay);
    return week === 'numeric' ? String(n) : `${context.weekText ?? 'W'}${week === 'long' ? ' ' : ''}${n}`;
  }
  if (omitZeroMinute && d.getMinutes() === 0 && options.hour) delete options.minute;
  let text = intl(code, options).format(d);
  if (meridiem === false) text = text.replace(/\s*[ap]\.?m\.?/i, '').trim();
  else if (meridiem === 'narrow') text = text.replace(/\s*([ap])\.?m\.?/i, (_, x) => x.toLowerCase());
  else if (meridiem === 'short' || meridiem === 'lowercase') text = text.replace(/\s*([ap])\.?m\.?/i, (_, x) => `${x.toLowerCase()}m`);
  return omitCommas ? text.replace(/,/g, '') : text;
}

export function formatRange(start, end, format, locale = 'default', context = {}) {
  const a = toDate(start);
  const b = toDate(end);
  if (typeof format === 'function') return String(format({ date: a, start: a, end: b, localeCodes: [locale] }));
  const last = format?.isEndExclusive ? addDays(b, -1) : b;
  const first = formatDate(a, format, locale, context);
  const second = formatDate(last, format, locale, context);
  if (first === second) return first;
  const { omitZeroMinute, omitCommas, meridiem, week, separator, isEndExclusive, locale: own, ...options } = format || {};
  const plain = !omitZeroMinute && !week && meridiem == null && !separator && last >= a;
  if (plain && Object.keys(options).length) {
    const formatter = intl(own || locale, options);
    if (formatter.formatRange) return formatter.formatRange(a, last);
  }
  return `${first}${separator || ' – '}${second}`;
}

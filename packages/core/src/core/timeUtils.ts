// @ts-nocheck
export const MS = {
  minute: 60 * 1000,
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
};

const DATE_ONLY = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

export function isDateOnly(value) {
  return typeof value === 'string' && DATE_ONLY.test(value.trim());
}

export function toDate(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return new Date(value[0], value[1] || 0, value[2] ?? 1, value[3] || 0, value[4] || 0, value[5] || 0);
  if (typeof value === 'string') {
    // `new Date('2026-12-16')` is UTC midnight, i.e. the wrong day west of Greenwich.
    const m = DATE_ONLY.exec(value.trim());
    if (m) return new Date(+m[1], +m[2] - 1, +(m[3] || 1));
  }
  return new Date(value);
}

export function isValidDate(date) {
  return date instanceof Date && !Number.isNaN(date.getTime());
}

export function startOfDay(date) {
  const d = toDate(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date) {
  const d = toDate(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function startOfWeek(date, firstDay = 1) {
  const d = startOfDay(date);
  const diff = (d.getDay() - firstDay + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export function endOfWeek(date, firstDay = 1) {
  const start = startOfWeek(date, firstDay);
  return endOfDay(addDays(start, 6));
}

export function startOfMonth(date) {
  const d = toDate(date);
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}

export function endOfMonth(date) {
  const d = toDate(date);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
}

export function startOfYear(date) {
  return new Date(toDate(date).getFullYear(), 0, 1);
}

export function addDays(date, amount) {
  const d = toDate(date);
  d.setDate(d.getDate() + amount);
  return d;
}

export function addWeeks(date, amount) {
  return addDays(date, amount * 7);
}

/** Clamped: 31 January + 1 month is 28/29 February, not 3 March. */
export function addMonths(date, amount) {
  const d = toDate(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + amount);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
}

/** Calendar days between two dates, whatever the DST changes in between. */
export function diffDays(from, to) {
  const a = toDate(from);
  const b = toDate(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / MS.day);
}

/** Wall-clock time of a day: 09:00 stays 09:00 on DST days. */
export function atMinutes(day, minutes) {
  const d = toDate(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minutes);
}

export function minutesOfDay(date) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/** Moves the wall clock by whole days, then by milliseconds. */
export function shiftDate(date, days = 0, ms = 0) {
  const d = toDate(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds() + ms);
}

export function weekNumber(date, mode = 'ISO', firstDay = 1) {
  if (typeof mode === 'function') return mode(toDate(date));
  if (mode === 'ISO' || firstDay === 1) {
    const thursday = addDays(startOfWeek(date, 1), 3);
    const firstThursday = addDays(startOfWeek(new Date(thursday.getFullYear(), 0, 4), 1), 3);
    return 1 + Math.round(diffDays(firstThursday, thursday) / 7);
  }
  const week = startOfWeek(date, firstDay);
  const year = addDays(week, 6).getFullYear();
  return 1 + Math.round(diffDays(startOfWeek(new Date(year, 0, 1), firstDay), week) / 7);
}

const pad = (n, size = 2) => String(Math.abs(n)).padStart(size, '0');

export function formatIso(date, options = {}) {
  const d = toDate(date);
  const day = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (options.omitTime) return day;
  const offset = -d.getTimezoneOffset();
  const zone = options.omitTimeZoneOffset ? '' : `${offset < 0 ? '-' : '+'}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
  return `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${zone}`;
}

/** Accepts '01:30', '01:30:00', '2.00:00:00', milliseconds or { years, months, weeks, days, hours, minutes... }. */
export function parseDuration(value) {
  if (value == null || value === false) return null;
  // Already parsed: its weeks are counted in its days.
  if (value._parsed) return value;
  if (typeof value === 'number') return { years: 0, months: 0, days: 0, milliseconds: value };
  if (typeof value === 'string') {
    const m = /^(-)?(?:(\d+)\.)?(\d+):(\d\d)(?::(\d\d)(?:\.(\d+))?)?$/.exec(value.trim());
    if (!m) return null;
    const sign = m[1] ? -1 : 1;
    return {
      years: 0,
      months: 0,
      days: sign * Number(m[2] || 0),
      milliseconds: sign * (Number(m[3]) * MS.hour + Number(m[4]) * MS.minute + Number(m[5] || 0) * 1000),
    };
  }
  const n = (...keys) => keys.reduce((sum, key) => sum + Number(value[key] || 0), 0);
  return {
    years: n('years', 'year'),
    months: n('months', 'month'),
    days: n('days', 'day') + 7 * n('weeks', 'week'),
    milliseconds: n('hours', 'hour') * MS.hour + n('minutes', 'minute') * MS.minute + n('seconds', 'second') * 1000 + n('milliseconds', 'millisecond', 'ms'),
    weeks: n('weeks', 'week') || undefined,
    _parsed: true,
  };
}

export function addDuration(date, duration, times = 1) {
  const d = parseDuration(duration);
  if (!d) return toDate(date);
  const months = (d.years * 12 + d.months) * times;
  return shiftDate(months ? addMonths(date, months) : date, d.days * times, d.milliseconds * times);
}

export function durationMinutes(value, fallback) {
  const d = parseDuration(value);
  return d ? d.days * 1440 + d.milliseconds / MS.minute : fallback;
}

export function formatTime(date, locale = 'default') {
  return toDate(date).toLocaleTimeString(locale === 'default' ? undefined : locale, { hour: 'numeric', minute: '2-digit' });
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function isToday(date, now = new Date()) {
  return isSameDay(toDate(date), now);
}

export function getDaysInRange(start, end) {
  const days = [];
  const cursor = startOfDay(start);
  const finish = endOfDay(end);
  while (cursor <= finish) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function parseTimeToMinutes(value, fallbackMinutes) {
  const minutes = durationMinutes(value, null);
  return minutes == null || Number.isNaN(minutes) ? fallbackMinutes : minutes;
}

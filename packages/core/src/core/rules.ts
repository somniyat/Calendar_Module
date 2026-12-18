// @ts-nocheck
import { addDays, atMinutes, formatIso, parseTimeToMinutes, startOfDay, toDate } from './timeUtils';

/** Normalizes businessHours to [{ days, from, to }]. Defaults: Monday to Friday, 09:00 to 17:00. */
export function parseHours(input) {
  if (!input) return null;
  const list = input === true ? [{}] : Array.isArray(input) ? input : [input];
  return list.map(item => ({
    days: item.daysOfWeek ?? [1, 2, 3, 4, 5],
    from: parseTimeToMinutes(item.startTime, 9 * 60),
    to: parseTimeToMinutes(item.endTime, 17 * 60),
  }));
}

export function hoursOfDay(hours, day) {
  return merge(hours
    .filter(h => !h.days || h.days.map(Number).includes(day.getDay()))
    .map(h => ({ start: atMinutes(day, h.from), end: atMinutes(day, h.to) })));
}

function merge(ranges) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  return sorted.reduce((out, range) => {
    const last = out[out.length - 1];
    if (last && range.start <= last.end) last.end = new Date(Math.max(last.end, range.end));
    else out.push({ ...range });
    return out;
  }, []);
}

/** The gaps of [start, end) not covered by `ranges`. */
export function complement(ranges, start, end) {
  const gaps = [];
  let cursor = start;
  merge(ranges).forEach(range => {
    if (range.start > cursor) gaps.push({ start: cursor, end: new Date(Math.min(range.start, end)) });
    if (range.end > cursor) cursor = range.end;
  });
  if (cursor < end) gaps.push({ start: cursor, end });
  return gaps;
}

function within(range, hours) {
  const ranges = [];
  for (let day = startOfDay(range.start); day < range.end; day = addDays(day, 1)) ranges.push(...hoursOfDay(hours, day));
  return merge(ranges).some(r => r.start <= range.start && r.end >= range.end);
}

export function validRange(calendar) {
  const { validRange: option } = calendar.options;
  const value = typeof option === 'function' ? option(calendar.now()) : option;
  return { start: value?.start != null ? toDate(value.start) : null, end: value?.end != null ? toDate(value.end) : null };
}

function meets(calendar, constraint, range, ignored) {
  if (!constraint) return true;
  if (constraint === 'businessHours') {
    const hours = parseHours(calendar.viewOptions.businessHours);
    if (!hours) return true;
    if (!range.allDay) return within(range, hours);
    for (let day = startOfDay(range.start); day < range.end; day = addDays(day, 1)) if (!hoursOfDay(hours, day).length) return false;
    return true;
  }
  if (typeof constraint === 'object') {
    if (constraint.start != null || constraint.end != null) {
      return (constraint.start == null || range.start >= toDate(constraint.start)) && (constraint.end == null || range.end <= toDate(constraint.end));
    }
    const hours = [{ days: constraint.daysOfWeek ?? null, from: parseTimeToMinutes(constraint.startTime, 0), to: parseTimeToMinutes(constraint.endTime, 1440) }];
    return within(range, hours);
  }
  const group = calendar.eventModel.inRange(range.start, range.end).filter(e => String(e.groupId || e.id) === String(constraint) && !ignored.has(e._uid.split('@')[0]));
  return merge(group.map(e => ({ start: e.start, end: e.end }))).some(r => r.start <= range.start && r.end >= range.end);
}

/** Can `moving` (an event, or null for a date selection) take this range? */
export function isAllowed(calendar, range, moving = null, ignoredUids = []) {
  const options = calendar.viewOptions;
  const limits = validRange(calendar);
  if ((limits.start && range.start < limits.start) || (limits.end && range.end > limits.end)) return false;

  const ignored = new Set([...(moving ? [moving._uid.split('@')[0]] : []), ...ignoredUids]);
  const constraint = moving ? moving.constraint ?? options.eventConstraint : options.selectConstraint;
  if (!meets(calendar, constraint, range, ignored)) return false;

  const own = moving ? moving.overlap ?? options.eventOverlap : options.selectOverlap;
  for (const other of calendar.eventModel.inRange(range.start, range.end)) {
    if (ignored.has(other._uid.split('@')[0])) continue;
    if (own === false || (moving && other.overlap === false)) return false;
    if (typeof own === 'function' && own(other, moving) === false) return false;
  }

  const info = {
    start: range.start, end: range.end, allDay: range.allDay,
    startStr: formatIso(range.start, { omitTime: range.allDay }), endStr: formatIso(range.end, { omitTime: range.allDay }),
  };
  const allows = moving ? [moving.allow, options.eventAllow] : [options.selectAllow];
  return allows.every(allow => typeof allow !== 'function' || allow(info, moving) !== false);
}

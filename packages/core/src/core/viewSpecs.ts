// @ts-nocheck
import { addDays, addDuration, parseDuration, startOfDay, startOfMonth, startOfWeek, startOfYear } from './timeUtils';
import { validRange } from './rules';

const SPECS = {
  dayGridMonth: { type: 'dayGrid', duration: { months: 1 }, month: true },
  dayGridWeek: { type: 'dayGrid', duration: { weeks: 1 } },
  dayGridDay: { type: 'dayGrid', duration: { days: 1 } },
  dayGridYear: { type: 'dayGrid', duration: { years: 1 }, month: true },
  timeGridWeek: { type: 'timeGrid', duration: { weeks: 1 } },
  timeGridDay: { type: 'timeGrid', duration: { days: 1 } },
  listDay: { type: 'list', duration: { days: 1 } },
  listWeek: { type: 'list', duration: { weeks: 1 } },
  listMonth: { type: 'list', duration: { months: 1 } },
  listYear: { type: 'list', duration: { years: 1 } },
  multiMonthYear: { type: 'multiMonth', duration: { years: 1 } },
  resourceTimelineDay: { type: 'timeline', duration: { days: 1 } },
  resourceTimelineWeek: { type: 'timeline', duration: { weeks: 1 } },
  resourceTimelineMonth: { type: 'timeline', duration: { months: 1 } },
};

const ALIASES = {
  month: 'dayGridMonth', week: 'timeGridWeek', day: 'timeGridDay', list: 'listWeek', year: 'multiMonthYear',
  basicWeek: 'dayGridWeek', basicDay: 'dayGridDay', agendaWeek: 'timeGridWeek', agendaDay: 'timeGridDay',
};

export const TIMELINE_VIEWS = ['resourceTimelineDay', 'resourceTimelineWeek', 'resourceTimelineMonth'];

export function canonicalView(name) {
  return ALIASES[name] || name;
}

function unitOf(duration) {
  if (duration.years) return 'year';
  if (duration.months) return 'month';
  if (duration.weeks) return 'week';
  return 'day';
}

/** Resolves a built-in view, an alias, or a custom view declared in `views: { name: { type, duration } }`. */
export function resolveView(name, options) {
  const custom = options.views?.[name];
  let canonical = canonicalView(name);
  let spec = SPECS[canonical];
  if (custom?.type && custom.type !== name) {
    const parent = resolveView(custom.type, { ...options, views: { ...options.views, [name]: undefined } })
      || { type: custom.type, duration: { days: 1 } };
    spec = { type: parent.type, duration: parent.duration, month: parent.month };
    canonical = name;
  }
  if (!spec || !['dayGrid', 'timeGrid', 'list', 'multiMonth', 'timeline'].includes(spec.type)) return null;

  let duration = spec.duration;
  if (custom?.dayCount) duration = { days: custom.dayCount };
  else if (custom?.duration) duration = custom.duration;
  const parsed = parseDuration(duration);
  const unit = unitOf({ ...parsed });
  const single = parsed.years + parsed.months + (parsed.weeks ?? parsed.days) === 1;
  const views = options.views || {};
  const layers = [views[spec.type], single ? views[unit] : null, canonical !== name ? views[canonical] : null, custom];
  const { type, duration: _d, dayCount, ...own } = Object.assign({}, ...layers.filter(Boolean));
  const month = spec.month && (unit === 'month' || unit === 'year') && !custom?.dayCount;
  return { name, canonical, type: spec.type, duration: parsed, unit, single, month, dayCount: custom?.dayCount ?? null, options: own };
}

export function isHidden(date, options) {
  return (options.hiddenDays || []).includes(date.getDay()) || (options.weekends === false && [0, 6].includes(date.getDay()));
}

export function visibleDays(start, end, options) {
  const days = [];
  for (let day = startOfDay(start); day < end; day = addDays(day, 1)) if (!isHidden(day, options)) days.push(day);
  return days;
}

/** current = the period named in the title; active = everything displayed, with adjacent-month days. Ends are exclusive. */
export function viewRange(spec, date, options) {
  let start;
  if (spec.unit === 'year') start = startOfYear(date);
  else if (spec.unit === 'month') start = startOfMonth(date);
  else if (spec.unit === 'week') start = startOfWeek(date, options.firstDay);
  else start = startOfDay(date);

  let end;
  if (spec.dayCount) {
    // dayCount counts displayed days, hidden ones excluded.
    end = start;
    for (let left = spec.dayCount, guard = 0; left > 0 && guard < 400; guard += 1) {
      if (!isHidden(end, options)) left -= 1;
      end = addDays(end, 1);
    }
  } else end = addDuration(start, spec.duration);

  let activeStart = start;
  let activeEnd = end;
  if (spec.month) {
    activeStart = startOfWeek(start, options.firstDay);
    const last = startOfWeek(addDays(end, -1), options.firstDay);
    activeEnd = addDays(last, 7);
    if (options.fixedWeekCount && spec.unit === 'month' && spec.single) activeEnd = addDays(activeStart, 42);
  }
  return { currentStart: start, currentEnd: end, activeStart, activeEnd };
}

/** The next date in a direction, skipping periods made only of hidden days. */
export function stepDate(spec, date, direction, options) {
  const step = options.dateIncrement || (spec.dayCount ? { days: spec.dayCount } : spec.duration);
  const base = spec.unit === 'month' || spec.unit === 'year' ? startOfMonth(date) : date;
  let next = addDuration(base, step, direction);
  for (let guard = 0; guard < 7 && spec.unit === 'day' && isHidden(next, options); guard += 1) next = addDays(next, direction);
  return next;
}

export function skipHidden(date, spec, options) {
  let day = date;
  for (let guard = 0; guard < 7 && spec.unit === 'day' && isHidden(day, options); guard += 1) day = addDays(day, 1);
  return day;
}

export function canNavigate(calendar, date) {
  const limits = validRange(calendar);
  const range = viewRange(calendar.spec, date, calendar.viewOptions);
  return (!limits.start || range.currentEnd > limits.start) && (!limits.end || range.currentStart < limits.end);
}

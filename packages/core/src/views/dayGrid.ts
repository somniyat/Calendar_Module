// @ts-nocheck
import { applyHooks, h } from '../core/dom';
import { eventComparator } from '../core/eventModel';
import { formatDate } from '../core/format';
import { hoursOfDay, parseHours, validRange } from '../core/rules';
import { addDays, formatIso, isToday, startOfWeek, weekNumber } from '../core/timeUtils';
import { visibleDays } from '../core/viewSpecs';
import { createEventElement, displayOf } from '../components/eventElement';
import { handleMoreLink, moreLinkLabel } from '../components/popover';
import { assignLevels, rowSegments } from '../layout/segments';

export function dayInfo(cal, date) {
  const now = cal.now();
  const limits = validRange(cal);
  const { currentStart, currentEnd } = cal.view;
  const next = addDays(date, 1);
  return {
    date, view: cal.view, dow: date.getDay(),
    isToday: isToday(date, now), isPast: next <= now, isFuture: date > now,
    isOther: date < currentStart || date >= currentEnd,
    isDisabled: Boolean((limits.start && next <= limits.start) || (limits.end && date >= limits.end)),
  };
}

export function dayClasses(info) {
  return [info.isToday && 'ec-today', info.isPast && 'ec-past', info.isFuture && 'ec-future', info.isOther && 'ec-muted', info.isDisabled && 'ec-disabled', `ec-day-${info.dow}`].filter(Boolean);
}

/** A day number, week number or header: opens the matching view when navLinks is on. */
export function navLink(cal, date, unit, content, className) {
  if (!cal.viewOptions.navLinks) return h('span', { class: className }, content);
  const label = cal.texts.navLinkHint.replace('$0', formatDate(date, { year: 'numeric', month: 'long', day: 'numeric' }, cal.viewOptions.locale));
  return h('button', {
    type: 'button', class: [className, 'ec-navlink'], title: label,
    onclick: ev => {
      ev.stopPropagation();
      const handler = unit === 'week' ? cal.viewOptions.navLinkWeekClick : cal.viewOptions.navLinkDayClick;
      if (typeof handler === 'function') handler.call(cal, date, ev);
      else cal._zoomTo(date, handler || unit);
    },
  }, content);
}

export function weekCell(cal, date, className) {
  const o = cal.viewOptions;
  const el = h('div', { class: className });
  const context = { weekMode: o.weekNumberCalculation, firstDay: o.firstDay, weekText: o.weekText ?? cal.texts.weekText };
  const text = formatDate(date, o.weekNumberFormat || { week: 'short' }, o.locale, context);
  const info = { num: weekNumber(date, o.weekNumberCalculation, o.firstDay), text, date, view: cal.view };
  applyHooks(cal, 'weekNumber', info, el, el, target => target.append(navLink(cal, date, 'week', text, 'ec-week-number')));
  return el;
}

/** Column headers. `linkable` is false when a column stands for a weekday, not for a date. */
export function headerCells(cal, days, defaultFormat, linkable = true) {
  const o = cal.viewOptions;
  return days.map(day => {
    const info = dayInfo(cal, day);
    const text = formatDate(day, o.dayHeaderFormat || defaultFormat, o.locale);
    const el = h('div', {
      class: ['ec-col-header', ...(linkable ? dayClasses(info).filter(c => c !== 'ec-muted') : [`ec-day-${info.dow}`])],
      role: 'columnheader',
      data: linkable ? { headerDate: formatIso(day, { omitTime: true }) } : {},
    });
    applyHooks(cal, 'dayHeader', { ...info, text }, el, el, target => {
      target.append(linkable ? navLink(cal, day, 'day', text, 'ec-col-header-text') : h('span', { class: 'ec-col-header-text' }, text));
    });
    return el;
  });
}

/**
 * One row of days with its events: a week of the month view, or the all-day row of the time grid.
 * Cells are in a layer of their own. Events sit in a CSS grid whose lines grow with their content,
 * so custom event content of any height never overlaps.
 */
export function createDayRow(cal, days, events, config = {}) {
  const o = cal.viewOptions;
  const columns = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };
  const hours = parseHours(o.businessHours);
  const cells = h('div', { class: 'ec-day-cells', role: 'row', style: columns });
  const backgrounds = h('div', { class: 'ec-day-highlights', style: columns });
  const highlights = h('div', { class: 'ec-day-highlights', style: columns });
  const front = h('div', { class: 'ec-day-front', style: columns });
  const row = h('div', { class: ['ec-day-row', config.className] }, cells, backgrounds, highlights, front);

  const infos = days.map(day => dayInfo(cal, day));
  const blank = infos.map(info => Boolean(config.month && info.isOther && o.showNonCurrentDates === false));
  infos.forEach((info, i) => {
    const day = days[i];
    const cell = h('div', {
      class: ['ec-month-cell', ...dayClasses(info), hours && !hoursOfDay(hours, day).length && 'ec-non-business', blank[i] && 'ec-blank'],
      role: 'gridcell',
      'aria-label': blank[i] ? null : formatDate(day, { dateStyle: 'full' }, o.locale),
      data: { date: formatIso(day, { omitTime: true }) },
    });
    cells.append(cell);
    if (blank[i]) return;
    const format = config.monthStarts && day.getDate() === 1 ? { month: 'short', day: 'numeric' } : { day: 'numeric' };
    const text = config.numbers === false ? '' : formatDate(day, format, o.locale);
    const top = h('div', { class: ['ec-month-date', ...dayClasses(info)], style: { gridColumn: String(i + 1), gridRow: '1' } });
    // In the time grid, the dayCell hooks run on the columns, not on the all-day row as well.
    if (config.zone !== 'allday') {
      applyHooks(cal, 'dayCell', { ...info, dayNumberText: text }, cell, top, target => {
        if (text) target.append(navLink(cal, day, 'day', text, 'ec-day-number'));
      });
    }
    front.append(top);
  });

  const addBackground = (event, from, to, seg = {}) => {
    const el = createEventElement(cal, event, { kind: 'background', isStart: Boolean(seg.isStart), isEnd: Boolean(seg.isEnd) });
    if (!el) return;
    el.style.gridColumn = `${from + 1} / ${to + 2}`;
    backgrounds.append(el);
  };

  const foreground = [];
  const inverse = new Map();
  events.forEach(event => {
    const display = displayOf(cal, event);
    if (display === 'none') return;
    if (display === 'background') {
      if (event.allDay) rowSegments([event], days, o).forEach(seg => addBackground(event, seg.from, seg.to, seg));
    } else if (display === 'inverse-background') {
      const key = event.groupId || event._uid;
      inverse.set(key, [...(inverse.get(key) || []), event]);
    } else foreground.push(event);
  });
  inverse.forEach(group => {
    const segs = rowSegments(group, days, o);
    days.forEach((_, i) => { if (!segs.some(seg => seg.from <= i && seg.to >= i)) addBackground(group[0], i, i); });
  });

  const segments = rowSegments(foreground.sort(eventComparator(o.eventOrder)), days, o)
    .filter(seg => blank.slice(seg.from, seg.to + 1).some(isBlank => !isBlank));
  const levels = assignLevels(segments);
  segments.forEach(seg => {
    const { event } = seg;
    const display = displayOf(cal, event);
    const dot = display === 'list-item' || (display === 'auto' && !event.allDay && seg.from === seg.to && seg.isStart && seg.isEnd);
    seg.el = createEventElement(cal, event, { kind: dot ? 'dot' : 'block', isStart: seg.isStart, isEnd: seg.isEnd, resizable: event.allDay });
    if (!seg.el) return;
    seg.el.style.gridColumn = `${seg.from + 1} / ${seg.to + 2}`;
    seg.el.style.gridRow = String(seg.level + 2);
    front.append(seg.el);
  });

  let links = [];
  /** Hides the lines from `limit` on and shows the "+n more" links. null shows everything. */
  function applyLimit(limit) {
    links.forEach(link => link.remove());
    links = [];
    segments.forEach(seg => { if (seg.el) seg.el.hidden = limit != null && seg.level >= limit; });
    if (limit == null || levels <= limit) return;
    days.forEach((day, i) => {
      const all = segments.filter(seg => seg.from <= i && seg.to >= i);
      const hidden = all.filter(seg => seg.level >= limit);
      if (!hidden.length || blank[i]) return;
      const text = moreLinkLabel(cal, hidden.length);
      const link = h('button', {
        type: 'button', class: 'ec-more', style: { gridColumn: String(i + 1), gridRow: String(limit + 2) },
        onclick: ev => {
          ev.stopPropagation();
          handleMoreLink(cal, ev, { day, events: all.map(seg => seg.event), hidden: hidden.map(seg => seg.event), anchor: cells.children[i] });
        },
      });
      applyHooks(cal, 'moreLink', { num: hidden.length, text, shortText: `+${hidden.length}`, view: cal.view }, link, link, target => target.append(text));
      front.append(link);
      links.push(link);
    });
  }

  function fit() {
    const { dayMaxEvents: max, dayMaxEventRows: maxRows } = o;
    if (typeof max === 'number') return applyLimit(levels > max ? max : null);
    if (typeof maxRows === 'number') return applyLimit(levels > maxRows ? Math.max(0, maxRows - 1) : null);
    if (max !== true && maxRows !== true) return undefined;
    if (config.autoLimit != null) return applyLimit(levels > config.autoLimit ? config.autoLimit : null);
    // true: as many lines as the height of the row allows.
    applyLimit(null);
    const available = row.clientHeight;
    if (!available || !levels) return undefined;
    const bottoms = Array(levels).fill(0);
    segments.forEach(seg => { if (seg.el) bottoms[seg.level] = Math.max(bottoms[seg.level], seg.el.offsetTop + seg.el.offsetHeight); });
    if (Math.max(...bottoms) <= available) return undefined;
    let limit = 0;
    while (limit < levels && bottoms[limit] <= available - 22) limit += 1;
    return applyLimit(limit);
  }

  return {
    el: row,
    fit,
    hit(x, y) {
      const box = row.getBoundingClientRect();
      if (y < box.top || y >= box.bottom) return null;
      const index = [...cells.children].findIndex(cell => {
        const r = cell.getBoundingClientRect();
        return x >= r.left && x < r.right;
      });
      if (index < 0 || blank[index] || infos[index].isDisabled) return null;
      const day = days[index];
      return { zone: config.zone || 'day', day, minutes: 0, start: day, end: addDays(day, 1), allDay: true, el: cells.children[index] };
    },
    highlight(range, className, color) {
      rowSegments([range], days, {}).forEach(seg => {
        highlights.append(h('div', { class: ['ec-highlight', className], style: { gridColumn: `${seg.from + 1} / ${seg.to + 2}`, '--ec-highlight-color': color } }));
      });
    },
    clear() { highlights.replaceChildren(); },
  };
}

/** Wraps rows into the object every view returns. */
export function rowsApi(el, rows) {
  return {
    el,
    fit: () => rows.forEach(row => row.fit()),
    hit: (x, y) => {
      for (const row of rows) {
        const hit = row.hit(x, y);
        if (hit) return hit;
      }
      return null;
    },
    highlight: (range, className, color) => rows.forEach(row => row.highlight(range, className, color)),
    clear: () => rows.forEach(row => row.clear()),
  };
}

/** A block of weeks: month view, dayGridWeek / dayGridDay, and each month of the year view. */
export function createWeeks(cal, range, events, config = {}) {
  const o = cal.viewOptions;
  const weeks = [];
  if (config.byWeek) {
    for (let week = startOfWeek(range.start, o.firstDay); week < range.end; week = addDays(week, 7)) {
      const days = visibleDays(week, addDays(week, 7), o);
      if (days.length) weeks.push(days);
    }
  } else weeks.push(visibleDays(range.start, range.end, o));

  const auto = o.dayMaxEvents === true || o.dayMaxEventRows === true;
  const table = h('div', { class: ['ec-month-view', auto && 'ec-fit-rows'], role: 'grid', 'aria-labelledby': `ec-title-${cal.uid}` });
  if (o.dayHeaders !== false) {
    const first = weeks[0] || [];
    const format = config.byWeek ? { weekday: 'short' } : first.length === 1 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' };
    const columns = h('div', { class: 'ec-day-columns', role: 'row', style: { gridTemplateColumns: `repeat(${first.length}, minmax(0, 1fr))` } }, headerCells(cal, first, format, !config.byWeek));
    table.append(h('div', { class: ['ec-month-weekdays', o.stickyHeaderDates && 'ec-sticky'] }, o.weekNumbers && h('div', { class: 'ec-week-cell' }), columns));
  }
  const body = h('div', { class: 'ec-month-grid', role: 'rowgroup' });
  const rows = weeks.map(days => {
    const row = createDayRow(cal, days, events, config);
    body.append(h('div', { class: 'ec-week' }, o.weekNumbers && weekCell(cal, days[0], 'ec-week-cell'), row.el));
    return row;
  });
  table.append(body);
  return { el: table, rows };
}

export default function dayGridView(cal) {
  const { view, spec } = cal;
  const events = cal.eventModel.inRange(view.activeStart, view.activeEnd);
  // Several weeks or months: one row per week. One week, or a number of days: a single row.
  const byWeek = Boolean(spec.month) || (spec.unit !== 'day' && !(spec.unit === 'week' && spec.single));
  const grid = createWeeks(cal, { start: view.activeStart, end: view.activeEnd }, events, {
    byWeek, numbers: byWeek, month: spec.month, monthStarts: byWeek && !(spec.unit === 'month' && spec.single),
  });
  return rowsApi(grid.el, grid.rows);
}

// @ts-nocheck
import { applyHooks, h } from '../core/dom';
import { eventComparator } from '../core/eventModel';
import { formatDate } from '../core/format';
import { complement, hoursOfDay, parseHours } from '../core/rules';
import { addDays, atMinutes, clamp, durationMinutes, isToday, minutesOfDay, startOfDay } from '../core/timeUtils';
import { visibleDays } from '../core/viewSpecs';
import { createEventElement, displayOf } from '../components/eventElement';
import { handleMoreLink, moreLinkLabel } from '../components/popover';
import { assignColumns } from '../layout/segments';
import { createDayRow, dayClasses, dayInfo, headerCells, weekCell } from './dayGrid';

export default function timeGridView(cal) {
  const { view, viewOptions: o } = cal;
  const days = visibleDays(view.activeStart, view.activeEnd, o);
  const events = cal.eventModel.inRange(view.activeStart, addDays(view.activeEnd, 1));
  const min = durationMinutes(o.slotMinTime, 0);
  const max = Math.max(durationMinutes(o.slotMaxTime, 1440), min + 1);
  const total = max - min;
  const slot = Math.max(1, durationMinutes(o.slotDuration, 30));
  const snap = Math.max(1, durationMinutes(o.snapDuration, slot));
  const slots = [];
  for (let m = min; m < max; m += slot) slots.push(m);
  // One label per hour unless the slots are longer than that.
  const labelEvery = durationMinutes(o.slotLabelInterval, slot >= 60 ? slot : Math.ceil(60 / slot) * slot);
  const columnsStyle = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };
  const percent = minutes => `${(minutes / total) * 100}%`;
  const now = () => cal.now();

  const root = h('div', { class: 'ec-timegrid-view', role: 'grid', 'aria-labelledby': `ec-title-${cal.uid}` });
  const head = h('div', { class: ['ec-timegrid-head', o.stickyHeaderDates && 'ec-sticky'] });
  if (o.dayHeaders !== false) {
    const format = days.length === 1 ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' };
    head.append(h('div', { class: 'ec-timegrid-row' },
      o.weekNumbers ? weekCell(cal, days[0], 'ec-timegrid-axis') : h('div', { class: 'ec-timegrid-axis' }),
      h('div', { class: 'ec-day-columns', role: 'row', style: columnsStyle }, headerCells(cal, days, format))));
  }

  // All-day row
  let allDay = null;
  if (o.allDaySlot !== false) {
    allDay = createDayRow(cal, days, events.filter(e => e.allDay), { numbers: false, zone: 'allday', className: 'ec-allday-row', autoLimit: 5 });
    const label = h('div', { class: 'ec-timegrid-axis ec-allday-label' });
    const text = o.allDayText ?? cal.texts.allDayText;
    applyHooks(cal, 'allDay', { text, view }, label, label, target => target.append(text));
    head.append(h('div', { class: 'ec-timegrid-row ec-timegrid-allday' }, label, allDay.el));
  }
  root.append(head);

  // Slots
  const axis = h('div', { class: 'ec-timegrid-axis ec-timegrid-labels' });
  const lanes = h('div', { class: 'ec-timegrid-lanes', 'aria-hidden': 'true' });
  slots.forEach(m => {
    const date = atMinutes(days[0] || view.activeStart, m);
    const major = (m - Math.ceil(min / labelEvery) * labelEvery) % labelEvery === 0;
    const label = h('div', { class: ['ec-timegrid-label', !major && 'ec-minor'], data: { time: m } });
    if (major) {
      const text = formatDate(date, o.slotLabelFormat || { hour: 'numeric', minute: '2-digit' }, o.locale);
      applyHooks(cal, 'slotLabel', { date, time: m, text, view, level: 0 }, label, label, target => target.append(h('span', {}, text)));
    }
    axis.append(label);
    const lane = h('div', { class: ['ec-timegrid-lane', !major && 'ec-minor'] });
    applyHooks(cal, 'slotLane', { date, time: m, view }, lane, lane);
    lanes.append(lane);
  });

  const hours = parseHours(o.businessHours);
  const order = eventComparator(o.eventOrder);
  const timed = events.filter(e => !e.allDay);
  const foreground = timed.filter(e => !['none', 'background', 'inverse-background'].includes(displayOf(cal, e))).sort(order);

  const columns = days.map(day => {
    const info = dayInfo(cal, day);
    const dayStart = atMinutes(day, min);
    const dayEnd = atMinutes(day, max);
    const minuteOf = date => clamp(date < startOfDay(day) ? 0 : (date >= addDays(day, 1) ? 1440 : 0) + minutesOfDay(date), min, max) - min;
    const place = (el, range) => {
      const top = minuteOf(range.start);
      el.style.top = percent(top);
      el.style.height = percent(Math.max(0, minuteOf(range.end) - top));
    };
    const col = h('div', { class: ['ec-timegrid-col', ...dayClasses(info).filter(c => c !== 'ec-muted')], role: 'gridcell' });
    const back = h('div', { class: 'ec-timegrid-back' });
    const highlights = h('div', { class: 'ec-timegrid-back' });
    const front = h('div', { class: 'ec-timegrid-slots' });
    col.append(back, highlights, front);
    applyHooks(cal, 'dayCell', { ...info, dayNumberText: '' }, col, back);

    if (hours) {
      complement(hoursOfDay(hours, day), dayStart, dayEnd).forEach(gap => {
        const el = h('div', { class: 'ec-non-business' });
        place(el, gap);
        back.append(el);
      });
    }
    const addBackground = (event, range) => {
      const el = createEventElement(cal, event, { kind: 'background', vertical: true });
      if (!el) return;
      place(el, range);
      back.append(el);
    };
    const inverse = new Map();
    events.forEach(event => {
      const display = displayOf(cal, event);
      if (display === 'background' && event.start < dayEnd && event.end > dayStart) addBackground(event, event);
      if (display === 'inverse-background' && !event.allDay) {
        const key = event.groupId || event._uid;
        inverse.set(key, [...(inverse.get(key) || []), event]);
      }
    });
    inverse.forEach(group => {
      complement(group.filter(e => e.start < dayEnd && e.end > dayStart), dayStart, dayEnd).forEach(gap => addBackground(group[0], gap));
    });

    // An event shorter than a slot still takes one slot, so that it can be read and clicked.
    const minimum = Math.min(slot, total);
    const segments = foreground.filter(e => e.start < dayEnd && e.end > dayStart).map(event => {
      const top = Math.min(minuteOf(event.start), total - minimum);
      const bottom = Math.max(minuteOf(event.end), top + minimum);
      return { event, top, bottom, isStart: event.start >= dayStart, isEnd: event.end <= dayEnd };
    }).sort((a, b) => a.top - b.top || b.bottom - a.bottom || order(a.event, b.event));
    const { shown, hidden } = assignColumns(segments, o.slotEventOverlap !== false, o.eventMaxStack ?? Infinity);
    shown.forEach(seg => {
      const el = createEventElement(cal, seg.event, { isStart: seg.isStart, isEnd: seg.isEnd, withEnd: true, vertical: true, resizable: true });
      if (!el) return;
      el.classList.add('ec-timegrid-event');
      if (seg.bottom - seg.top <= 45) el.classList.add('ec-event-short');
      Object.assign(el.style, {
        top: percent(seg.top), height: percent(seg.bottom - seg.top), zIndex: String(seg.stack + 1),
        insetInlineStart: `${seg.left * 100}%`, width: `calc(${seg.width * 100}% - 3px)`,
      });
      if (o.eventMinHeight) el.style.minHeight = `${o.eventMinHeight}px`;
      front.append(el);
    });
    // One "+n more" per group of hidden events that touch each other.
    const groups = [];
    hidden.forEach(seg => {
      const group = groups.find(g => seg.top < g.bottom && seg.bottom > g.top);
      if (group) {
        group.items.push(seg);
        group.top = Math.min(group.top, seg.top);
        group.bottom = Math.max(group.bottom, seg.bottom);
      } else groups.push({ top: seg.top, bottom: seg.bottom, items: [seg] });
    });
    groups.forEach(group => {
      const text = moreLinkLabel(cal, group.items.length);
      const link = h('button', {
        type: 'button', class: 'ec-more ec-timegrid-more', style: { top: percent(group.top), height: percent(group.bottom - group.top) },
        onclick: ev => {
          ev.stopPropagation();
          const all = segments.filter(seg => seg.top < group.bottom && seg.bottom > group.top);
          handleMoreLink(cal, ev, { day, events: all.map(s => s.event), hidden: group.items.map(s => s.event), anchor: link, allDay: false });
        },
      });
      applyHooks(cal, 'moreLink', { num: group.items.length, text, shortText: `+${group.items.length}`, view }, link, link, target => target.append(text));
      front.append(link);
    });
    return { day, col, highlights, place, dayStart, dayEnd, info };
  });

  const grid = h('div', { class: 'ec-day-columns ec-timegrid-columns', role: 'row', style: columnsStyle }, columns.map(c => c.col));
  const body = h('div', { class: 'ec-timegrid-row ec-timegrid-body' }, axis, h('div', { class: 'ec-timegrid-area' }, lanes, grid));
  if (o.expandRows) root.classList.add('ec-expand-rows');
  root.append(body);

  function updateNow() {
    body.querySelectorAll('.ec-now-line-h, .ec-now-arrow').forEach(el => el.remove());
    if (!o.nowIndicator) return;
    const date = now();
    const minutes = minutesOfDay(date);
    const column = columns.find(c => isToday(c.day, date));
    if (!column || minutes < min || minutes >= max) return;
    const line = h('div', { class: 'ec-now-line-h', style: { top: percent(minutes - min) } });
    const arrow = h('div', { class: 'ec-now-arrow', style: { top: percent(minutes - min) } });
    applyHooks(cal, 'nowIndicator', { date, isAxis: false, view }, line, line);
    applyHooks(cal, 'nowIndicator', { date, isAxis: true, view }, arrow, arrow);
    column.col.append(line);
    axis.append(arrow);
  }
  updateNow();

  return {
    el: root,
    updateNow,
    fit: () => allDay?.fit(),
    scrollTop: time => {
      const minutes = clamp(durationMinutes(time, 360) - min, 0, total);
      return (body.offsetHeight * minutes) / total;
    },
    hit(x, y) {
      const inAllDay = allDay?.hit(x, y);
      if (inAllDay) return inAllDay;
      const box = grid.getBoundingClientRect();
      if (y < Math.max(box.top, head.getBoundingClientRect().bottom - 1) || y >= box.bottom) return null;
      const column = columns.find(c => { const r = c.col.getBoundingClientRect(); return x >= r.left && x < r.right; });
      if (!column || column.info.isDisabled) return null;
      const minutes = min + Math.floor((((y - box.top) / box.height) * total) / snap) * snap;
      return {
        zone: 'time', day: column.day, minutes, allDay: false, el: column.col,
        start: atMinutes(column.day, minutes), end: atMinutes(column.day, Math.min(minutes + snap, max)),
      };
    },
    highlight(range, className, color, content) {
      if (range.allDay) {
        allDay?.highlight(range, className, color);
        return;
      }
      let first = true;
      columns.forEach(c => {
        if (range.start >= c.dayEnd || range.end <= c.dayStart) return;
        const el = h('div', { class: ['ec-highlight', className], style: { '--ec-highlight-color': color } }, first ? content : null);
        first = false;
        c.place(el, range);
        c.highlights.append(el);
      });
    },
    clear() {
      allDay?.clear();
      columns.forEach(c => c.highlights.replaceChildren());
    },
  };
}

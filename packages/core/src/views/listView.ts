// @ts-nocheck
import { applyHooks, h } from '../core/dom';
import { eventComparator } from '../core/eventModel';
import { formatDate, formatRange } from '../core/format';
import { addDays, formatIso } from '../core/timeUtils';
import { visibleDays } from '../core/viewSpecs';
import { createEventElement, displayOf } from '../components/eventElement';
import { dayClasses, dayInfo, navLink } from './dayGrid';

function timeText(cal, event, day) {
  const o = cal.viewOptions;
  if (o.displayEventTime === false) return '';
  const next = addDays(day, 1);
  if (event.allDay || (event.start <= day && event.end >= next)) return o.allDayText ?? cal.texts.allDayText;
  const format = o.eventTimeFormat || { hour: 'numeric', minute: '2-digit' };
  const start = event.start < day ? day : event.start;
  if (!event._hasEnd || o.displayEventEnd === false) return formatDate(start, format, o.locale);
  const end = event.end > next ? next : event.end;
  return formatRange(start, end, typeof format === 'function' ? format : { separator: ' – ', ...format }, o.locale);
}

export default function listView(cal) {
  const { view, viewOptions: o } = cal;
  const order = eventComparator(o.eventOrder);
  const events = cal.eventModel.inRange(view.activeStart, view.activeEnd)
    .filter(e => !['none', 'background', 'inverse-background'].includes(displayOf(cal, e)));
  const root = h('div', { class: 'ec-list' });

  visibleDays(view.activeStart, view.activeEnd, o).forEach(day => {
    const next = addDays(day, 1);
    const own = events.filter(e => e.start < next && e.end > day).sort((a, b) => Number(b.allDay) - Number(a.allDay) || order(a, b));
    if (!own.length) return;
    const info = dayInfo(cal, day);
    const text = o.listDayFormat === false ? '' : formatDate(day, o.listDayFormat, o.locale);
    const sideText = o.listDaySideFormat === false ? '' : formatDate(day, o.listDaySideFormat, o.locale);
    const header = h('div', { class: ['ec-list-day', ...dayClasses(info)], role: 'heading', 'aria-level': '3', data: { headerDate: formatIso(day, { omitTime: true }) } });
    applyHooks(cal, 'dayHeader', { ...info, text, sideText }, header, header, target => {
      if (text) target.append(navLink(cal, day, 'day', text, 'ec-list-day-text'));
      if (sideText) target.append(h('span', { class: 'ec-list-day-side' }, sideText));
    });
    root.append(header);
    own.forEach(event => {
      const el = createEventElement(cal, event, {
        kind: 'dot', interactive: false, isStart: event.start >= day, isEnd: event.end <= next, timeText: timeText(cal, event, day),
      });
      if (!el) return;
      el.classList.add('ec-list-event');
      root.append(el);
    });
  });

  if (!root.children.length) {
    const empty = h('div', { class: 'ec-list-empty', role: 'status' });
    const text = o.noEventsText ?? cal.texts.noEventsText;
    applyHooks(cal, 'noEvents', { text, view }, empty, empty, target => target.append(text));
    root.append(empty);
  }
  return { el: root, fit() {}, hit: () => null, highlight() {}, clear() {} };
}

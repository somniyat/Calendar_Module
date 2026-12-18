// @ts-nocheck
import { applyHooks, h } from '../core/dom';
import { formatDate, formatRange } from '../core/format';

const TIME_FORMAT = { hour: 'numeric', minute: '2-digit' };

export function canMove(cal, event) {
  return event.startEditable ?? event.editable ?? cal.viewOptions.eventStartEditable ?? cal.viewOptions.editable ?? false;
}

export function canResize(cal, event) {
  return event.durationEditable ?? event.editable ?? cal.viewOptions.eventDurationEditable ?? cal.viewOptions.editable ?? false;
}

export function eventColors(cal, event) {
  const o = cal.viewOptions;
  const background = event.backgroundColor || o.eventBackgroundColor || o.eventColor;
  return { background, border: event.borderColor || o.eventBorderColor || background, text: event.textColor || o.eventTextColor };
}

export function eventTimeText(cal, event, { isStart = true, isEnd = true, withEnd = false } = {}) {
  const o = cal.viewOptions;
  if (event.allDay || o.displayEventTime === false) return '';
  const format = o.eventTimeFormat || TIME_FORMAT;
  const showEnd = o.displayEventEnd ?? withEnd;
  if (isStart && isEnd && showEnd && event._hasEnd) {
    return formatRange(event.start, event.end, typeof format === 'function' ? format : { separator: ' – ', ...format }, o.locale);
  }
  return isStart ? formatDate(event.start, format, o.locale) : '';
}

/**
 * Builds one event segment and runs the eventClassNames / eventContent / eventDidMount /
 * eventWillUnmount hooks, plus the v4 `eventRender`. Returns null when eventRender returned false.
 */
export function createEventElement(cal, event, config = {}) {
  const { kind = 'block', isStart = true, isEnd = true, isMirror = false, withEnd = false, vertical = false, resizable = false } = config;
  const o = cal.viewOptions;
  const now = cal.now();
  const colors = eventColors(cal, event);
  const background = kind === 'background';
  const dot = kind === 'dot';
  const draggable = !background && config.interactive !== false && canMove(cal, event);
  const sizable = !background && resizable && canResize(cal, event);
  const clickable = !background && (o.eventInteractive ?? Boolean(event.url || o.eventClick || cal.popupApi));
  const timeText = config.timeText ?? eventTimeText(cal, event, { isStart, isEnd, withEnd });
  const link = event.url && !background;

  const el = h(link ? 'a' : 'div', {
    class: [
      background ? 'ec-bg-event' : 'ec-event', `ec-event-${kind}`,
      vertical ? 'ec-event-v' : 'ec-event-h',
      isStart && 'ec-event-start', isEnd && 'ec-event-end',
      event.end <= now && 'ec-event-past', event.start > now && 'ec-event-future', event.start <= now && event.end > now && 'ec-event-ongoing',
      draggable && 'ec-event-draggable', sizable && 'ec-event-resizable', clickable && 'ec-event-clickable', isMirror && 'ec-event-mirror',
      ...event.classNames,
    ],
    href: link ? event.url : null,
    draggable: link ? 'false' : null,
    tabindex: clickable && !link ? '0' : null,
    role: clickable && !link ? 'button' : null,
    data: { eventId: event.id, eventUid: event._uid },
    style: background
      ? { background: event.backgroundColor || o.eventBackgroundColor || null }
      : dot ? { '--ec-event-dot': colors.border } : { background: colors.background, borderColor: colors.border, color: colors.text },
  });

  const main = h('div', { class: 'ec-event-main' });
  const info = {
    event, timeText, backgroundColor: colors.background, borderColor: colors.border, textColor: colors.text, view: cal.view,
    isDraggable: draggable, isStartResizable: Boolean(sizable && o.eventResizableFromStart), isEndResizable: Boolean(sizable),
    isMirror, isStart, isEnd, isPast: event.end <= now, isFuture: event.start > now, isToday: event.start <= now && event.end > now,
  };
  const pending = [cal._afterMount.length, cal._beforeUnmount.length];
  applyHooks(cal, 'event', info, el, main, target => {
    if (dot) target.append(h('span', { class: 'ec-event-dot', 'aria-hidden': 'true' }));
    if (timeText) target.append(h('span', { class: 'ec-event-time' }, timeText));
    if (event.title) target.append(h('span', { class: 'ec-event-title' }, event.title));
  });
  el.append(main);

  if (sizable && !isMirror) {
    if (isStart && o.eventResizableFromStart) el.append(h('span', { class: 'ec-resizer ec-resizer-start', data: { ecResize: 'start' } }));
    if (isEnd) el.append(h('span', { class: 'ec-resizer ec-resizer-end', data: { ecResize: 'end' } }));
  }

  if (typeof o.eventRender === 'function') {
    const result = o.eventRender({ event, el, view: cal.view, isMirror, isStart, isEnd });
    if (result === false) {
      // Never displayed: no mount / unmount hooks either.
      [cal._afterMount.length, cal._beforeUnmount.length] = pending;
      return null;
    }
    if (result instanceof HTMLElement && result !== el) {
      result.dataset.eventId = event.id;
      result.dataset.eventUid = event._uid;
      return result;
    }
  }
  return el;
}

export function displayOf(cal, event) {
  return event.display || cal.viewOptions.eventDisplay || 'auto';
}

// @ts-nocheck
import { h } from '../core/dom';
import { formatRange } from '../core/format';
import { isAllowed } from '../core/rules';
import { addDays, atMinutes, diffDays, durationMinutes, formatIso, MS, shiftDate } from '../core/timeUtils';
import { canMove, canResize, eventColors } from '../components/eventElement';
import { closePopover } from '../components/popover';

/** Calendars able to receive an external element. */
const calendars = new Set();

function dateInfo(date, allDay) {
  return { date, dateStr: formatIso(date, { omitTime: allDay }), allDay };
}

function rangeInfo(range) {
  return {
    start: range.start, end: range.end, allDay: range.allDay,
    startStr: formatIso(range.start, { omitTime: range.allDay }), endStr: formatIso(range.end, { omitTime: range.allDay }),
  };
}

/** Follows one pointer from pointerdown to pointerup, with the drag threshold and the touch long press. */
function trackPointer(down, { distance, delay, onStart, onMove, onEnd }) {
  const touch = down.pointerType === 'touch';
  let active = false;
  let last = down;
  let timer = null;

  const start = ev => {
    active = true;
    document.body.classList.add('ec-dragging');
    onStart(ev);
  };
  const move = ev => {
    if (ev.pointerId !== down.pointerId) return;
    last = ev;
    const moved = Math.hypot(ev.clientX - down.clientX, ev.clientY - down.clientY);
    if (!active) {
      // A finger that moves before the long press is scrolling the page.
      if (touch) { if (moved > 10) finish(ev, true); return; }
      if (moved < distance) return;
      start(ev);
    }
    onMove(ev);
  };
  const up = ev => { if (ev.pointerId === down.pointerId) finish(ev, false); };
  const cancel = ev => { if (ev.pointerId === down.pointerId) finish(ev, true); };
  const key = ev => { if (ev.key === 'Escape' && active) { ev.preventDefault(); finish(last, true); } };
  const touchmove = ev => { if (active && ev.cancelable) ev.preventDefault(); };

  function finish(ev, cancelled) {
    clearTimeout(timer);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', cancel);
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('touchmove', touchmove);
    document.body.classList.remove('ec-dragging', 'ec-not-allowed');
    onEnd(ev, { cancelled, active });
  }

  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('keydown', key, true);
  document.addEventListener('touchmove', touchmove, { passive: false });
  if (touch) timer = setTimeout(() => { start(last); onMove(last); }, delay);
}

function createGhost(source, ev) {
  const box = source.getBoundingClientRect();
  const ghost = source.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.classList.add('ec-ghost');
  Object.assign(ghost.style, { width: `${box.width}px`, height: `${box.height}px`, left: `${box.left}px`, top: `${box.top}px` });
  document.body.append(ghost);
  return {
    move(x, y) { ghost.style.transform = `translate(${x - ev.clientX}px, ${y - ev.clientY}px)`; },
    remove() { ghost.remove(); },
    revert(duration) {
      if (!duration) { ghost.remove(); return; }
      ghost.style.transition = `transform ${duration}ms, opacity ${duration}ms`;
      ghost.style.transform = 'translate(0, 0)';
      setTimeout(() => ghost.remove(), duration);
    },
  };
}

function autoScroller(cal) {
  let frame = null;
  let pointer = null;
  const step = () => {
    const scroller = cal._scroller;
    if (pointer && scroller && cal.options.dragScroll) {
      const box = scroller.getBoundingClientRect();
      if (pointer.clientX > box.left && pointer.clientX < box.right) {
        if (pointer.clientY > box.bottom - 40 && pointer.clientY < box.bottom + 40) scroller.scrollTop += 8;
        else if (pointer.clientY < box.top + 40 && pointer.clientY > box.top - 40) scroller.scrollTop -= 8;
      }
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return { move(ev) { pointer = ev; }, stop() { cancelAnimationFrame(frame); } };
}

/** Where an event lands when it is dragged from one hit to another. */
function movedRange(cal, event, from, to) {
  const days = diffDays(from.day, to.day);
  const length = event.end - event.start;
  if (to.zone === 'time' && event.allDay) {
    const start = to.start;
    const keep = cal.options.allDayMaintainDuration && event._hasEnd;
    const end = keep ? new Date(start.getTime() + length) : shiftDate(start, 0, durationMinutes(cal.options.defaultTimedEventDuration, 60) * MS.minute);
    return { start, end, allDay: false, hasEnd: Boolean(keep) };
  }
  if (to.zone === 'allday' && !event.allDay) return { start: to.day, end: addDays(to.day, 1), allDay: true, hasEnd: false };
  const ms = to.zone === 'time' && from.zone === 'time' ? (to.minutes - from.minutes) * MS.minute : 0;
  return { start: shiftDate(event.start, days, ms), end: shiftDate(event.end, days, ms), allDay: event.allDay, hasEnd: event._hasEnd };
}

function resizedRange(event, side, from, to) {
  if (to.zone === 'allday' && !event.allDay) return null;
  if (to.zone === 'time' && event.allDay) return null;
  const days = diffDays(from.day, to.day);
  const ms = to.zone === 'time' ? (to.minutes - from.minutes) * MS.minute : 0;
  const start = side === 'start' ? shiftDate(event.start, days, ms) : event.start;
  const end = side === 'end' ? shiftDate(event.end, days, ms) : event.end;
  return end > start ? { start, end, allDay: event.allDay, hasEnd: true } : null;
}

export default function pointerPlugin(cal) {
  let drag = null;
  let suppressClick = false;

  const eventOf = el => cal._findEvent(el?.dataset.eventUid);
  const basePayload = ev => ({ jsEvent: ev, view: cal.view });

  function preview(range, className, color, content) {
    cal.viewObj.clear();
    cal.viewObj.highlight(range, className, color, content);
  }

  function rangeLabel(range) {
    if (range.allDay) return null;
    const { eventTimeFormat, locale } = cal.viewOptions;
    return h('span', { class: 'ec-highlight-time' }, formatRange(range.start, range.end, { separator: ' – ', ...(eventTimeFormat || { hour: 'numeric', minute: '2-digit' }) }, locale));
  }

  function dragEvent(down, el, event, side) {
    const from = cal.viewObj.hit(down.clientX, down.clientY)
      // From the "+n more" popover, the starting point is the day of the popover.
      || (cal._popover ? { zone: 'day', day: cal._popover.day, minutes: 0 } : null);
    if (!from) return;
    const kind = side ? 'Resize' : 'Drag';
    const color = eventColors(cal, event).background;
    const group = event.groupId ? cal.eventModel.all().filter(e => e.groupId === event.groupId && e._uid !== event._uid.split('@')[0] && !e._recur) : [];
    let ghost = null;
    let scroll = null;
    let range = null;
    let valid = false;

    trackPointer(down, {
      distance: cal.options.eventDragMinDistance,
      delay: cal.options.eventLongPressDelay ?? cal.options.longPressDelay,
      onStart: ev => {
        drag = event;
        cal._interacting = true;
        if (!side) ghost = createGhost(el, down);
        scroll = autoScroller(cal);
        cal.el.querySelectorAll(`[data-event-uid="${event._uid}"]`).forEach(node => node.classList.add('ec-event-moving'));
        closePopover(cal);
        cal._emit(`event${kind}Start`, { ...basePayload(ev), event, el });
      },
      onMove: ev => {
        ghost?.move(ev.clientX, ev.clientY);
        scroll.move(ev);
        const hit = cal.viewObj.hit(ev.clientX, ev.clientY);
        const next = hit && (side ? resizedRange(event, side, from, hit) : movedRange(cal, event, from, hit));
        if (!next) {
          if (!side) { range = null; valid = false; cal.viewObj.clear(); }
          return;
        }
        range = next;
        valid = isAllowed(cal, range, event, group.map(e => e._uid));
        document.body.classList.toggle('ec-not-allowed', !valid);
        preview(range, valid ? 'ec-highlight-event' : 'ec-highlight-invalid', color, rangeLabel(range));
      },
      onEnd: (ev, { cancelled, active }) => {
        if (!active) return;
        drag = null;
        scroll.stop();
        cal.viewObj.clear();
        cal.el.querySelectorAll('.ec-event-moving').forEach(node => node.classList.remove('ec-event-moving'));
        cal._interacting = false;
        // The click fired by the browser after a drag is not a click on the event.
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        cal._emit(`event${kind}Stop`, { ...basePayload(ev), event, el });

        const changed = range && (+range.start !== +event.start || +range.end !== +event.end || range.allDay !== event.allDay);
        if (cancelled || !valid || !changed) {
          ghost?.revert(changed && !valid ? cal.options.dragRevertDuration : 0);
          cal._flushRender();
          return;
        }
        ghost?.remove();
        commit(ev, event, range, group, kind, el);
      },
    });
  }

  function commit(ev, event, range, group, kind, el) {
    const target = cal.eventModel.byUid(event._uid);
    const oldEvent = event._clone();
    const startDelta = { years: 0, months: 0, days: diffDays(event.start, range.start), milliseconds: 0 };
    startDelta.milliseconds = range.start - shiftDate(event.start, startDelta.days);
    const endDelta = { years: 0, months: 0, days: diffDays(event.end, range.end), milliseconds: 0 };
    endDelta.milliseconds = range.end - shiftDate(event.end, endDelta.days);

    const before = [target, ...group].map(e => ({ event: e, raw: e.raw, allDay: e.allDay }));
    const patch = event._recur
      ? cal.eventModel.recurPatch(event, range.start, range.end)
      : { start: range.start, end: range.hasEnd ? range.end : null, allDay: range.allDay };
    cal._pauseRender(() => {
      cal._changeEvent(target, patch);
      if (kind === 'Drag' && range.allDay === event.allDay) {
        group.forEach(e => cal._changeEvent(e, {
          start: shiftDate(e.start, startDelta.days, startDelta.milliseconds),
          end: e._hasEnd ? shiftDate(e.end, startDelta.days, startDelta.milliseconds) : null,
        }));
      }
    });

    const payload = {
      ...basePayload(ev), event: target, oldEvent, relatedEvents: group, el,
      resourceId: target.resourceId, resource: null, date: range.start,
      revert: () => cal._pauseRender(() => before.forEach(item => cal._changeEvent(item.event, item.raw, { replace: true, allDay: item.allDay }))),
    };
    if (kind === 'Drag') cal._emit('eventDrop', { ...payload, delta: startDelta });
    else cal._emit('eventResize', { ...payload, startDelta, endDelta, end: range.end });
    cal._emit('eventChange', payload);
  }

  function dragDates(down, from) {
    const selectable = cal.viewOptions.selectable;
    let to = from;
    let range = null;
    let valid = false;
    let scroll = null;
    const compute = hit => {
      const [a, b] = from.start <= hit.start ? [from, hit] : [hit, from];
      return { start: a.start, end: b.end, allDay: from.allDay };
    };
    trackPointer(down, {
      distance: selectable ? Math.max(1, cal.options.selectMinDistance) : Infinity,
      delay: cal.options.selectLongPressDelay ?? cal.options.longPressDelay,
      onStart: () => {
        if (!selectable) return;
        cal._interacting = true;
        scroll = autoScroller(cal);
      },
      onMove: ev => {
        if (!selectable) return;
        scroll.move(ev);
        const hit = cal.viewObj.hit(ev.clientX, ev.clientY);
        if (!hit || hit.zone !== from.zone) return;
        to = hit;
        range = compute(hit);
        valid = isAllowed(cal, range);
        document.body.classList.toggle('ec-not-allowed', !valid);
        const mirror = cal.viewOptions.selectMirror && !range.allDay;
        preview(range, valid ? (mirror ? 'ec-highlight-event' : 'ec-highlight-select') : 'ec-highlight-invalid', cal.viewOptions.eventColor, mirror ? rangeLabel(range) : null);
      },
      onEnd: (ev, { cancelled, active }) => {
        scroll?.stop();
        if (selectable) cal._interacting = false;
        if (cancelled) {
          if (active) { cal.viewObj.clear(); cal._flushRender(); }
          return;
        }
        const end = active ? to : cal.viewObj.hit(ev.clientX, ev.clientY);
        const sameCell = end && +end.start === +from.start && end.zone === from.zone;
        if (sameCell) {
          cal._emit('dateClick', { ...basePayload(ev), ...dateInfo(from.start, from.allDay), dayEl: from.el, el: from.el, resourceId: null, resource: null });
          if (cal._destroyed) return;
        }
        if (selectable && (active || (sameCell && !cal.options.selectMinDistance))) {
          const final = active ? range : compute(from);
          cal.viewObj.clear();
          cal._flushRender();
          if (final && isAllowed(cal, final)) {
            cal._select(final, ev);
            if (!sameCell && !ev.defaultPrevented) cal.popupApi?.open(final.start, null, final.end);
          }
        }
        if (sameCell && !ev.defaultPrevented) cal.popupApi?.open(from.start, null);
      },
    });
  }

  function onPointerDown(ev) {
    if (ev.button !== 0 || !ev.isPrimary) return;
    const inside = ev.target instanceof Element && cal.el.contains(ev.target) ? ev.target : null;
    if (cal._selection && cal.viewOptions.unselectAuto !== false) {
      const { unselectCancel } = cal.viewOptions;
      if (!(unselectCancel && ev.target.closest?.(unselectCancel))) cal.unselect(ev);
    }
    if (!inside || cal.mode === 'timeline' || !cal.viewObj) return;
    const el = inside.closest('.ec-event[data-event-uid]');
    if (el) {
      const event = eventOf(el);
      if (!event) return;
      const side = inside.closest('[data-ec-resize]')?.dataset.ecResize;
      if (side ? canResize(cal, event) : canMove(cal, event) && !el.classList.contains('ec-list-event')) dragEvent(ev, el, event, side);
      return;
    }
    if (inside.closest('button, a, input, select, textarea, .ec-popover, .ec-header, .ec-col-header')) return;
    const hit = cal.viewObj.hit(ev.clientX, ev.clientY);
    if (hit) dragDates(ev, hit);
  }

  function onClickCapture(ev) {
    if (!suppressClick) return;
    suppressClick = false;
    ev.preventDefault();
    ev.stopPropagation();
  }

  const onSelectStart = ev => { if (drag || cal._interacting) ev.preventDefault(); };

  document.addEventListener('pointerdown', onPointerDown);
  cal.el.addEventListener('click', onClickCapture, true);
  document.addEventListener('selectstart', onSelectStart);
  calendars.add(cal);

  return {
    destroy() {
      document.removeEventListener('pointerdown', onPointerDown);
      cal.el.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('selectstart', onSelectStart);
      calendars.delete(cal);
    },
  };
}

/**
 * Makes the children of a container droppable on calendars that have `droppable: true`.
 * new OmniCalendar.Draggable(el, { itemSelector: '.item', eventData: el => ({ title: el.textContent }) })
 * Without eventData, the data-event attribute (JSON) is used.
 */
export class Draggable {
  constructor(container, settings = {}) {
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    this.settings = settings;
    this._down = ev => this._start(ev);
    this.container.addEventListener('pointerdown', this._down);
  }

  _data(el) {
    const { eventData } = this.settings;
    if (eventData) return typeof eventData === 'function' ? eventData(el) : eventData;
    try { return el.dataset.event ? JSON.parse(el.dataset.event) : null; } catch { return null; }
  }

  _start(down) {
    if (down.button !== 0 || !down.isPrimary) return;
    const { itemSelector } = this.settings;
    const el = itemSelector ? down.target.closest(itemSelector) : this.container;
    if (!el || !this.container.contains(el)) return;
    const data = this._data(el);
    const create = data && data.create !== false;
    let ghost = null;
    let target = null;

    const locate = ev => {
      for (const cal of calendars) {
        const o = cal.viewOptions;
        if (!o.droppable || cal.mode === 'timeline' || !cal.viewObj) continue;
        const accept = o.dropAccept;
        if (accept && !(typeof accept === 'function' ? accept(el) : el.matches(accept))) continue;
        const hit = cal.viewObj.hit(ev.clientX, ev.clientY);
        if (!hit) continue;
        let { start } = hit;
        let { allDay } = hit;
        if (hit.zone === 'day' && data?.startTime) {
          start = atMinutes(hit.day, durationMinutes(data.startTime, 0));
          allDay = false;
        }
        const minutes = data?.duration ? durationMinutes(data.duration, null) : null;
        const end = minutes ? shiftDate(start, 0, minutes * MS.minute)
          : allDay ? addDays(start, 1) : shiftDate(start, 0, durationMinutes(cal.options.defaultTimedEventDuration, 60) * MS.minute);
        const range = { start, end, allDay, hasEnd: Boolean(minutes) };
        return { cal, hit, range, valid: isAllowed(cal, range) };
      }
      return null;
    };

    trackPointer(down, {
      distance: this.settings.minDistance ?? 5,
      delay: this.settings.longPressDelay ?? 600,
      onStart: () => { ghost = createGhost(el, down); },
      onMove: ev => {
        ghost.move(ev.clientX, ev.clientY);
        target?.cal.viewObj.clear();
        target = locate(ev);
        document.body.classList.toggle('ec-not-allowed', Boolean(target && !target.valid));
        target?.cal.viewObj.highlight(target.range, target.valid ? 'ec-highlight-event' : 'ec-highlight-invalid', data?.color || target.cal.viewOptions.eventColor);
      },
      onEnd: (ev, { cancelled, active }) => {
        if (!active) return;
        target?.cal.viewObj.clear();
        if (cancelled || !target?.valid) { ghost.revert(300); return; }
        ghost.remove();
        const { cal, range } = target;
        cal._emit('drop', { ...dateInfo(range.start, range.allDay), draggedEl: el, jsEvent: ev, view: cal.view, resource: null });
        if (!create) return;
        const { create: _c, duration, startTime, ...props } = data;
        const event = cal.addEvent({ ...props, start: range.start, ...(range.hasEnd ? { end: range.end } : {}), allDay: range.allDay });
        cal._emit('eventReceive', { event, relatedEvents: [], draggedEl: el, view: cal.view, revert: () => event.remove() });
      },
    });
  }

  destroy() {
    this.container.removeEventListener('pointerdown', this._down);
  }
}

export { rangeInfo };

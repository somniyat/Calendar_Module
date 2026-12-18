// @ts-nocheck
import { h } from '../core/dom';
import { formatDate } from '../core/format';
import { createEventElement } from './eventElement';

/** The list opened by "+2 more". One at a time, closed by Escape or a click outside. */
export function openPopover(cal, { day, events, anchor }) {
  closePopover(cal);
  const format = cal.viewOptions.dayPopoverFormat || { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  const title = formatDate(day, format, cal.viewOptions.locale);
  const body = h('div', { class: 'ec-popover-body' }, events.map(event => createEventElement(cal, event)));
  const close = h('button', { type: 'button', class: 'ec-popover-close', 'aria-label': cal.texts.close, onclick: () => closePopover(cal, true) }, '×');
  const el = h('div', { class: 'ec-popover', role: 'dialog', 'aria-label': title }, h('div', { class: 'ec-popover-header' }, h('span', { class: 'ec-popover-title' }, title), close), body);
  cal.el.append(el);

  const root = cal.el.getBoundingClientRect();
  const cell = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(4, Math.min(cell.left - root.left, root.width - el.offsetWidth - 4))}px`;
  el.style.top = `${Math.max(4, Math.min(cell.top - root.top, root.height - el.offsetHeight - 4))}px`;

  const outside = ev => { if (!el.contains(ev.target)) closePopover(cal); };
  const key = ev => { if (ev.key === 'Escape') closePopover(cal, true); };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', key);
  cal._popover = {
    day,
    restore: cal.el.contains(document.activeElement) ? document.activeElement : null,
    destroy() {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key);
      el.remove();
    },
  };
  close.focus({ preventScroll: true });
  cal._flushMounts();
}

export function closePopover(cal, restoreFocus = false) {
  const popover = cal._popover;
  if (!popover) return;
  cal._popover = null;
  popover.destroy();
  if (restoreFocus && popover.restore?.isConnected) popover.restore.focus({ preventScroll: true });
}

/** Runs moreLinkClick: 'popover', a view name, or a function that may return either. */
export function handleMoreLink(cal, jsEvent, { day, events, hidden, anchor, allDay = true }) {
  let action = cal.viewOptions.moreLinkClick || 'popover';
  if (typeof action === 'function') {
    const toSeg = event => ({ event, start: event.start, end: event.end, isStart: event.start >= day, isEnd: true });
    action = action({ date: day, allDay, allSegs: events.map(toSeg), hiddenSegs: hidden.map(toSeg), jsEvent, view: cal.view });
  }
  if (action === 'popover') openPopover(cal, { day, events, anchor });
  else if (typeof action === 'string') cal._zoomTo(day, action);
}

export function moreLinkLabel(cal, count) {
  const { moreLinkText } = cal.viewOptions;
  if (typeof moreLinkText === 'function') return String(moreLinkText(count));
  return `+${count} ${moreLinkText && moreLinkText !== true ? moreLinkText : cal.texts.moreText}`;
}

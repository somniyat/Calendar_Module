// @ts-nocheck
import { h } from '../core/dom';
import { formatDate } from '../core/format';
import { addDays, addMonths, startOfWeek } from '../core/timeUtils';
import { createWeeks, rowsApi } from './dayGrid';

/** multiMonthYear, or any { type: 'multiMonth', duration: { months: n } }. */
export default function multiMonthView(cal) {
  const { view, viewOptions: o } = cal;
  const events = cal.eventModel.inRange(view.activeStart, view.activeEnd);
  const root = h('div', { class: 'ec-multimonth', style: { '--ec-multimonth-min': `${o.multiMonthMinWidth}px`, '--ec-multimonth-columns': String(o.multiMonthMaxColumns) } });
  const rows = [];
  try {
    for (let month = view.currentStart; month < view.currentEnd; month = addMonths(month, 1)) {
      const end = addMonths(month, 1);
      // Each month is drawn as a month view of its own; days of the neighbours are left blank.
      cal.view = { ...view, currentStart: month, currentEnd: end };
      cal.viewOptions = { ...o, showNonCurrentDates: false };
      const last = startOfWeek(addDays(end, -1), o.firstDay);
      const grid = createWeeks(cal, { start: month, end: addDays(last, 7) }, events, { byWeek: true, month: true });
      rows.push(...grid.rows);
      const title = formatDate(month, o.multiMonthTitleFormat || { month: 'long' }, o.locale);
      root.append(h('section', { class: 'ec-multimonth-month', 'aria-label': title }, h('h3', { class: 'ec-multimonth-title' }, title), grid.el));
    }
  } finally {
    cal.view = view;
    cal.viewOptions = o;
  }
  return rowsApi(root, rows);
}

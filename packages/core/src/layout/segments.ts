// @ts-nocheck
import { addDays, durationMinutes, minutesOfDay, startOfDay } from '../core/timeUtils';

/** Days covered by an event, as [first, last) midnights. */
export function daySpan(event, options) {
  const first = startOfDay(event.start);
  let last = startOfDay(event.end);
  if (!event.allDay) {
    const over = minutesOfDay(event.end);
    if (over > 0 && over >= durationMinutes(options.nextDayThreshold, 0)) last = addDays(last, 1);
  }
  if (last <= first) last = addDays(first, 1);
  return { first, last };
}

/** Splits events over a row of displayed days: { event, from, to, isStart, isEnd }, `to` included. */
export function rowSegments(events, days, options) {
  const segments = [];
  events.forEach(event => {
    const { first, last } = daySpan(event, options);
    let from = -1;
    let to = -1;
    days.forEach((day, i) => {
      if (day >= first && day < last) {
        if (from < 0) from = i;
        to = i;
      }
    });
    if (from < 0) return;
    segments.push({ event, from, to, isStart: first >= days[from], isEnd: last <= addDays(days[to], 1) });
  });
  return segments;
}

/** First free line for each segment, in the given order. Returns the number of lines. */
export function assignLevels(segments) {
  const lines = [];
  segments.forEach(seg => {
    let level = lines.findIndex(line => !line.some(other => other.from <= seg.to && other.to >= seg.from));
    if (level < 0) level = lines.push([]) - 1;
    lines[level].push(seg);
    seg.level = level;
  });
  return lines.length;
}

/**
 * Side-by-side columns for the overlapping events of one day. Segments carry top / bottom;
 * they receive left / width (fractions of the column) and stack. Segments past `maxStack`
 * columns are returned apart.
 */
export function assignColumns(segments, overlap = true, maxStack = Infinity) {
  const shown = [];
  const hidden = [];
  let cluster = [];
  let clusterEnd = -Infinity;
  const meets = (a, b) => a.top < b.bottom && a.bottom > b.top;

  const flush = () => {
    const count = Math.max(0, ...cluster.map(seg => seg.stack + 1));
    cluster.forEach(seg => {
      let span = 1;
      while (seg.stack + span < count && !cluster.some(o => o.stack === seg.stack + span && meets(o, seg))) span += 1;
      seg.left = seg.stack / count;
      seg.width = span / count;
      if (overlap && seg.stack + span < count) seg.width = Math.min(1 - seg.left, seg.width * 1.7);
    });
    cluster = [];
    clusterEnd = -Infinity;
  };

  segments.forEach(seg => {
    if (seg.top >= clusterEnd) flush();
    let stack = 0;
    while (cluster.some(o => o.stack === stack && meets(o, seg))) stack += 1;
    if (stack >= maxStack) {
      hidden.push(seg);
      return;
    }
    seg.stack = stack;
    cluster.push(seg);
    shown.push(seg);
    clusterEnd = Math.max(clusterEnd, seg.bottom);
  });
  flush();
  return { shown, hidden };
}

// @ts-nocheck
import { classList } from './dom';
import { formatDate, formatRange } from './format';
import {
  addDays, addDuration, atMinutes, diffDays, formatIso, isDateOnly, isValidDate, MS, parseDuration, parseTimeToMinutes, shiftDate, startOfDay, toDate,
} from './timeUtils';

const KNOWN = new Set([
  'id', 'groupId', 'title', 'start', 'end', 'date', 'allDay', 'url', 'className', 'classNames', 'display', 'rendering', 'editable', 'startEditable',
  'durationEditable', 'resourceEditable', 'overlap', 'constraint', 'allow', 'color', 'backgroundColor', 'borderColor', 'textColor', 'resourceId',
  'extendedProps', 'daysOfWeek', 'startTime', 'endTime', 'startRecur', 'endRecur', 'duration',
]);

let uidCounter = 0;

/** What callbacks receive as `event`, and what getEventById returns. */
export class EventObject {
  get startStr() { return formatIso(this.start, { omitTime: this.allDay }); }
  get endStr() { return this.end ? formatIso(this.end, { omitTime: this.allDay }) : ''; }
  get isRecurring() { return Boolean(this._recur); }

  setProp(name, value) { this._patch({ [name]: value }); }
  setExtendedProp(name, value) { this._patch({ extendedProps: { ...this.extendedProps, [name]: value } }); }
  setStart(start, options = {}) {
    const next = toDate(start);
    const end = options.maintainDuration && this._hasEnd ? new Date(this.end.getTime() + (next - this.start)) : undefined;
    this._patch({ start: next, ...(end ? { end } : {}) });
  }
  setEnd(end) { this._patch({ end: end == null ? null : toDate(end) }); }
  setDates(start, end, options = {}) {
    this._patch({ start: toDate(start), end: end == null ? null : toDate(end), allDay: options.allDay ?? this.allDay });
  }
  setAllDay(allDay) { this._patch({ allDay, end: null }); }
  moveStart(delta) { this._patch({ start: addDuration(this.start, delta) }); }
  moveEnd(delta) { this._patch({ end: addDuration(this.end, delta) }); }
  moveDates(delta) { this._patch({ start: addDuration(this.start, delta), ...(this._hasEnd ? { end: addDuration(this.end, delta) } : {}) }); }
  remove() { this._calendar?._removeEvent(this); }
  formatRange(format) {
    const locale = this._calendar?.options.locale;
    return this._hasEnd ? formatRange(this.start, this.end, format, locale) : formatDate(this.start, format, locale);
  }
  toPlainObject() {
    const { id, title, start, end, allDay, extendedProps } = this;
    return { ...(id ? { id } : {}), title, start, ...(this._hasEnd ? { end } : {}), allDay, ...(Object.keys(extendedProps).length ? { extendedProps } : {}) };
  }
  toJSON() { return this.toPlainObject(); }

  _patch(patch) {
    if (this._calendar) this._calendar._changeEvent(this, patch);
  }
  _clone() { return Object.assign(Object.create(EventObject.prototype), this); }
}

export function normalizeEvent(event, idFactory, settings = {}) {
  const { options = {}, source = null, calendar = null } = settings;
  const raw = { ...event };
  const recurring = raw.daysOfWeek != null || raw.startRecur != null || raw.endRecur != null || (raw.startTime != null && raw.start == null);
  const pick = (key, fallback = null) => raw[key] ?? source?.meta?.[key] ?? fallback;

  const startInput = raw.start ?? raw.date;
  let allDay = raw.allDay ?? source?.meta?.allDayDefault ?? source?.meta?.defaultAllDay ?? options.defaultAllDay;
  if (allDay == null) allDay = recurring ? raw.startTime == null : isDateOnly(startInput) && (raw.end == null || isDateOnly(raw.end));

  let recur = null;
  let start;
  let end = raw.end != null ? toDate(raw.end) : null;
  if (recurring) {
    recur = {
      daysOfWeek: raw.daysOfWeek == null ? null : raw.daysOfWeek.map(Number),
      startMinutes: allDay ? 0 : parseTimeToMinutes(raw.startTime, 0),
      endMinutes: allDay || raw.endTime == null ? null : parseTimeToMinutes(raw.endTime, null),
      duration: raw.duration ?? null,
      from: raw.startRecur != null ? toDate(raw.startRecur) : null,
      to: raw.endRecur != null ? toDate(raw.endRecur) : null,
    };
    start = atMinutes(recur.from || new Date(), recur.startMinutes);
    end = recur.endMinutes == null ? null : atMinutes(start, recur.endMinutes);
  } else {
    start = toDate(startInput);
  }

  if (allDay) {
    start = startOfDay(start);
    if (end) end = startOfDay(end);
  }
  // As in FullCalendar, an end that is not after the start is ignored.
  const hasEnd = isValidDate(end) && end > start;
  if (!hasEnd) end = addDuration(start, allDay ? options.defaultAllDayEventDuration ?? { days: 1 } : options.defaultTimedEventDuration ?? '01:00:00');

  const extendedProps = { ...(raw.extendedProps || {}) };
  Object.keys(raw).forEach(key => { if (!KNOWN.has(key) && !(key in extendedProps)) extendedProps[key] = raw[key]; });

  return Object.assign(new EventObject(), {
    id: raw.id ?? idFactory(),
    groupId: raw.groupId ?? '',
    title: raw.title ?? (raw.display === 'background' ? '' : '(No title)'),
    start,
    end,
    allDay: Boolean(allDay),
    url: raw.url ?? '',
    display: raw.display ?? raw.rendering ?? source?.meta?.display ?? null,
    classNames: [...classList(source?.meta?.classNames ?? source?.meta?.className), ...classList(raw.classNames ?? raw.className)],
    color: raw.color ?? raw.backgroundColor ?? source?.meta?.color ?? source?.meta?.backgroundColor ?? null,
    backgroundColor: raw.backgroundColor ?? raw.color ?? source?.meta?.backgroundColor ?? source?.meta?.color ?? null,
    borderColor: raw.borderColor ?? raw.color ?? source?.meta?.borderColor ?? source?.meta?.color ?? null,
    textColor: pick('textColor'),
    editable: pick('editable'),
    startEditable: pick('startEditable'),
    durationEditable: pick('durationEditable'),
    overlap: pick('overlap'),
    constraint: pick('constraint'),
    allow: pick('allow'),
    resourceId: raw.resourceId ?? null,
    extendedProps,
    source: source?.api ?? null,
    raw: event,
    _hasEnd: hasEnd,
    _recur: recur,
    _source: source,
    _calendar: calendar,
    _uid: `e${++uidCounter}`,
  });
}

export class EventModel {
  constructor(events = [], settings = {}) {
    this._id = 1;
    this._events = [];
    this._settings = settings;
    this.load(events);
  }

  _nextId = () => `ec-${this._id++}`;

  _normalize(event, source) {
    const transform = [source?.meta?.eventDataTransform, this._settings.options?.eventDataTransform].filter(Boolean);
    const data = transform.reduce((value, fn) => (value ? fn(value) || value : value), event);
    if (!data || data === false) return null;
    const normalized = normalizeEvent(data, this._nextId, { ...this._settings, source });
    if (isValidDate(normalized.start)) return normalized;
    console.warn('[OmniCalendar] event ignored, invalid start date:', event);
    return null;
  }

  _normalizeAll(events, source = null) {
    return (Array.isArray(events) ? events : []).map(e => this._normalize(e, source)).filter(Boolean);
  }

  load(events = []) {
    this._events = this._normalizeAll(events);
  }

  replaceSource(source, events) {
    this.removeSource(source);
    this._events.push(...this._normalizeAll(events, source));
  }

  removeSource(source) {
    this._events = this._events.filter(e => e._source !== source);
  }

  add(event, source = null) {
    const normalized = this._normalize(event, source);
    if (normalized) this._events.push(normalized);
    return normalized;
  }

  remove(id) {
    this._events = this._events.filter(e => String(e.id) !== String(id));
  }

  removeUid(uid) {
    this._events = this._events.filter(e => e._uid !== uid);
  }

  update(id, patch) {
    const event = this.byId(id);
    return event ? this.patch(event, patch) : null;
  }

  /** Same object before and after, so references held by the page stay valid. */
  patch(event, patch) {
    const uid = event._uid;
    const target = this._events.find(e => e._uid === uid) || event;
    const raw = { ...target.raw, allDay: target.allDay, ...patch };
    if ('classNames' in patch) delete raw.className;
    if ('date' in raw && 'start' in patch) delete raw.date;
    const next = normalizeEvent(raw, () => target.id, { ...this._settings, source: target._source });
    return Object.assign(target, next, { _uid: uid });
  }

  all() {
    return this._events;
  }

  byId(id) {
    return this._events.find(e => String(e.id) === String(id)) || null;
  }

  byUid(uid) {
    return this._events.find(e => e._uid === String(uid).split('@')[0]) || null;
  }

  /** Occurrences overlapping [start, end): recurring events are expanded. */
  inRange(start, end) {
    const found = [];
    this._events.forEach(event => {
      if (!event._recur) {
        if (event.start < end && event.end > start) found.push(event);
        return;
      }
      const { daysOfWeek, startMinutes, endMinutes, duration, from, to } = event._recur;
      const length = duration != null
        ? parseDuration(duration)
        : event.allDay ? { days: 1 } : { milliseconds: ((endMinutes ?? startMinutes + (event.end - event.start) / MS.minute) - startMinutes) * MS.minute };
      const spanDays = Math.ceil((parseDuration(length).days || 0) + parseDuration(length).milliseconds / MS.day);
      let day = addDays(startOfDay(start), -spanDays);
      if (from && from > day) day = startOfDay(from);
      for (; day < end; day = addDays(day, 1)) {
        if (to && day >= to) break;
        if (daysOfWeek && !daysOfWeek.includes(day.getDay())) continue;
        const instanceStart = atMinutes(day, startMinutes);
        const instanceEnd = addDuration(instanceStart, length);
        if (instanceStart < end && instanceEnd > start) {
          const instance = event._clone();
          found.push(Object.assign(instance, { start: instanceStart, end: instanceEnd, _hasEnd: true, _uid: `${event._uid}@${formatIso(day, { omitTime: true })}` }));
        }
      }
    });
    return found;
  }

  /** Moving one occurrence moves the whole series, as FullCalendar does. */
  recurPatch(event, start, end) {
    const days = diffDays(event.start, start);
    const hhmm = date => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    const endMinutes = diffDays(start, end) * 1440 + end.getHours() * 60 + end.getMinutes();
    const { daysOfWeek, from, to } = event._recur;
    return {
      ...(daysOfWeek ? { daysOfWeek: daysOfWeek.map(d => (((d + days) % 7) + 7) % 7) } : {}),
      ...(from && days ? { startRecur: shiftDate(from, days) } : {}),
      ...(to && days ? { endRecur: shiftDate(to, days) } : {}),
      ...(event.allDay ? {} : { startTime: hhmm(start), endTime: `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}` }),
    };
  }
}

const ORDER = {
  start: (a, b) => a.start - b.start,
  end: (a, b) => a.end - b.end,
  duration: (a, b) => (a.end - a.start) - (b.end - b.start),
  allDay: (a, b) => Number(b.allDay) - Number(a.allDay),
  title: (a, b) => String(a.title).localeCompare(String(b.title)),
};

export function eventComparator(order) {
  if (typeof order === 'function') return order;
  const specs = (Array.isArray(order) ? order : String(order || '').split(',')).map(item => {
    if (typeof item === 'function') return item;
    const name = item.trim();
    const desc = name.startsWith('-');
    const key = name.replace(/^[-+]/, '');
    const value = e => e[key] ?? e.extendedProps?.[key];
    const compare = ORDER[key] || ((a, b) => (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0));
    return desc ? (a, b) => compare(b, a) : compare;
  });
  return (a, b) => {
    for (const compare of specs) {
      const result = compare(a, b);
      if (result) return result;
    }
    return 0;
  };
}

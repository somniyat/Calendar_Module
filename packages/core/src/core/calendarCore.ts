// @ts-nocheck
import { closePopover } from '../components/popover';
import { renderToolbar } from '../components/toolbar';
import interactionPlugin from '../plugins/interactionPlugin';
import pointerPlugin, { Draggable, rangeInfo } from '../plugins/pointerPlugin';
import popupPlugin from '../plugins/popupPlugin';
import dayGridView from '../views/dayGrid';
import listView from '../views/listView';
import multiMonthView from '../views/multiMonth';
import resourceTimelineView from '../views/resourceTimelineView';
import timeGridView from '../views/timeGrid';
import { h } from './dom';
import { EventModel } from './eventModel';
import { createSource, runSource } from './eventSources';
import { formatDate, formatRange } from './format';
import { addLocale, localeTexts } from './locales';
import { DEFAULT_OPTIONS, normalizeOptions } from './options';
import { ResourceModel } from './resourceModel';
import { validRange } from './rules';
import { addDays, addDuration, addMonths, formatIso, isDateOnly, isValidDate, startOfDay, toDate } from './timeUtils';
import { resolveView, skipHidden, stepDate, TIMELINE_VIEWS, viewRange, visibleDays } from './viewSpecs';

const VIEWS = { dayGrid: dayGridView, timeGrid: timeGridView, list: listView, multiMonth: multiMonthView };

const TITLES = {
  year: { year: 'numeric' },
  month: { year: 'numeric', month: 'long' },
  week: { year: 'numeric', month: 'short', day: 'numeric' },
  day: { year: 'numeric', month: 'long', day: 'numeric' },
};

const DEFAULT_TOOLBAR = { left: 'prev,next today datePicker add', center: 'title' };

let calendarCounter = 0;

export default class CalendarCore {
  constructor(el, options = {}) {
    this.el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!this.el) throw new Error('[OmniCalendar] element not found');

    this.uid = ++calendarCounter;
    this.options = { ...DEFAULT_OPTIONS, ...normalizeOptions(options) };
    this._listeners = {};
    this._afterMount = [];
    this._beforeUnmount = [];
    this._sources = [];
    this._loading = 0;
    this._paused = 0;

    const wanted = this.options.initialView || this.options.defaultView;
    this.mode = this.options.mode || (TIMELINE_VIEWS.includes(wanted) ? 'timeline' : 'standard');
    this._setView(this._isAllowed(wanted) ? wanted : this._defaultView());

    const initial = this.options.initialDate != null ? toDate(this.options.initialDate) : this.now();
    this.currentDate = this._clampDate(startOfDay(isValidDate(initial) ? initial : this.now()));
    this._updateTexts();
    this.eventModel = new EventModel([], { options: this.options, calendar: this });
    this.resourceModel = new ResourceModel(this.options.resources, this.options.resourceFieldMap);
    this._loadSources();

    this.plugins = [];
    this._initPlugins();
    this._bindRoot();
    this.render();
    this._fetch();
  }

  /* ---------- options and view ---------- */

  _initPlugins() {
    const wanted = this.options.plugins || [];
    if (wanted.includes('popup')) this.plugins.push(popupPlugin(this));
    if (wanted.includes('interaction')) this.plugins.push(pointerPlugin(this), interactionPlugin(this));
  }

  _updateTexts() {
    this.texts = localeTexts(this.options.locale);
  }

  _isAllowed(view) {
    const spec = resolveView(view, this.options);
    return Boolean(spec) && (spec.type === 'timeline') === (this.mode === 'timeline');
  }

  _defaultView() {
    return this.mode === 'timeline' ? TIMELINE_VIEWS[0] : 'month';
  }

  _setView(name) {
    this.currentView = name;
    this.spec = resolveView(name, this.options);
    this.viewOptions = { ...this.options, ...normalizeOptions(this.spec.options) };
  }

  _clampDate(date) {
    const limits = validRange(this);
    if (limits.start && date < limits.start) return startOfDay(limits.start);
    if (limits.end && date >= limits.end) return startOfDay(new Date(limits.end.getTime() - 1));
    return date;
  }

  _updateView() {
    const { spec, viewOptions } = this;
    const range = viewRange(spec, skipHidden(this.currentDate, spec, viewOptions), viewOptions);
    this.view = { type: this.currentView, title: this._title(range), ...range, calendar: this, getOption: name => this.viewOptions[name] };
  }

  _title({ currentStart, currentEnd }) {
    const { titleFormat, titleRangeSeparator, locale } = this.viewOptions;
    const { unit, single } = this.spec;
    const format = titleFormat || (unit === 'day' && !single ? TITLES.week : TITLES[unit]);
    // Hidden days at either end are not displayed, so the title must not name them.
    const shown = unit === 'week' || unit === 'day' ? visibleDays(currentStart, currentEnd, this.viewOptions) : [];
    const first = shown[0] || currentStart;
    const last = shown[shown.length - 1] || addDays(currentEnd, -1);
    if (unit !== 'week' && single) return formatDate(currentStart, format, locale, { end: last });
    return formatRange(first, last, titleRangeSeparator && typeof format !== 'function' ? { ...format, separator: titleRangeSeparator } : format, locale);
  }

  now() {
    const { now } = this.options;
    const value = typeof now === 'function' ? now() : now;
    return value != null ? toDate(value) : new Date();
  }

  getOption(name) { return this.options[name]; }
  setOption(name, value) { this.setOptions({ [name]: value }); }

  setOptions(nextOptions = {}) {
    const next = normalizeOptions(nextOptions);
    const previousMode = this.mode;
    Object.assign(this.options, next);
    this.mode = this.options.mode || this.mode;
    this._updateTexts();

    if ('events' in next || 'eventSources' in next) this._loadSources();
    if ('resources' in next || 'resourceFieldMap' in next) this.resourceModel.load(this.options.resources || [], this.options.resourceFieldMap || {});

    this._setView(previousMode !== this.mode || !resolveView(this.currentView, this.options) ? this._defaultView() : this.currentView);
    this.render();
    this._fetch();
  }

  /* ---------- callbacks ---------- */

  on(name, handler) {
    this._listeners[name] = [...(this._listeners[name] || []), handler];
    return this;
  }
  off(name, handler) {
    this._listeners[name] = handler ? (this._listeners[name] || []).filter(fn => fn !== handler) : [];
    return this;
  }
  trigger(name, ...args) { this._emit(name, ...args); }

  _emit(name, ...args) {
    const option = this.viewOptions[name];
    const handlers = [...(typeof option === 'function' ? [option] : []), ...(this._listeners[name] || [])];
    handlers.forEach(fn => fn.apply(this, args));
  }

  /* ---------- event sources ---------- */

  _loadSources() {
    this._sources = [this.options.events, ...(this.options.eventSources || [])].map(input => createSource(input, this)).filter(Boolean);
    this.eventModel.load([]);
    this._sources.filter(source => source.kind === 'array').forEach(source => this.eventModel.replaceSource(source, source.content));
  }

  /** Loads the sources whose data does not cover the displayed dates (or all of them when forced). */
  _fetch(sources = this._sources, force = false) {
    if (this._destroyed) return;
    const range = { start: this.view.activeStart, end: this.view.activeEnd };
    sources.filter(source => source.kind !== 'array').forEach(source => {
      const known = source.fetched;
      const covered = known && (this.options.lazyFetching !== false
        ? known.start <= range.start && known.end >= range.end
        : +known.start === +range.start && +known.end === +range.end);
      if (covered && !force) return;
      source.fetched = range;
      source.request += 1;
      const { request } = source;
      this._setLoading(1);
      runSource(source, range, this.options, (error, events) => {
        this._setLoading(-1);
        // A newer request, a removed source or a destroyed calendar makes this answer useless.
        if (this._destroyed || request !== source.request || !this._sources.includes(source)) return;
        if (error) {
          source.fetched = null;
          console.warn('[OmniCalendar] event source failed:', error);
          source.meta.failure?.(error);
          this._emit('eventSourceFailure', error);
          return;
        }
        const replaced = source.meta.success?.(events) ?? this.options.eventSourceSuccess?.(events);
        this.eventModel.replaceSource(source, Array.isArray(replaced) ? replaced : events);
        this.render();
        this._emit('eventsSet', this.getEvents());
      });
    });
  }

  _setLoading(change) {
    const before = this._loading > 0;
    this._loading += change;
    const after = this._loading > 0;
    if (before !== after && !this._destroyed) this._emit('loading', after, this.view);
  }

  _removeSource(source) {
    this._sources = this._sources.filter(item => item !== source);
    this.eventModel.removeSource(source);
    this.render();
  }

  addEventSource(input) {
    const source = createSource(input, this);
    if (!source) return null;
    this._sources.push(source);
    if (source.kind === 'array') {
      this.eventModel.replaceSource(source, source.content);
      this.render();
    } else this._fetch([source]);
    return source.api;
  }
  removeEventSource(input) {
    const source = this._sources.find(item => item.api === input || item.key === input || item.input === input);
    if (source) this._removeSource(source);
  }
  removeAllEventSources() {
    this._sources.forEach(source => this.eventModel.removeSource(source));
    this._sources = [];
    this.render();
  }
  getEventSources() { return this._sources.map(source => source.api); }
  getEventSourceById(id) { return this.getEventSources().find(api => api.id === String(id)) || null; }
  refetchEvents() { this._fetch(this._sources, true); }

  /* ---------- events ---------- */

  addEvent(event, source) {
    const owner = source ? this._sources.find(item => item.api === source || (item.api.id && item.api.id === String(source))) : null;
    const added = this.eventModel.add(event, owner || null);
    this.render();
    if (added) {
      this._emit('eventAdd', { event: added, relatedEvents: [], revert: () => added.remove() });
      this._emitEventsChange('add', added);
    }
    return added;
  }
  removeEvent(id) {
    const event = this.eventModel.byId(id);
    this.eventModel.remove(id);
    this.render();
    this._emitRemoved(event);
  }
  _removeEvent(event) {
    this.eventModel.removeUid(event._uid.split('@')[0]);
    this.render();
    this._emitRemoved(event);
  }
  _emitRemoved(event) {
    if (event) this._emit('eventRemove', { event, relatedEvents: [], revert: () => this.addEvent({ ...event.raw, id: event.id }) });
    this._emitEventsChange('remove', event);
  }
  removeAllEvents() {
    this.eventModel.load([]);
    this.render();
    this._emitEventsChange('remove', null);
  }
  updateEvent(id, patch) {
    const event = this.eventModel.byId(id);
    return event ? this._changeEvent(event, patch) : null;
  }
  getEvents() { return this.eventModel.all(); }
  getEventById(id) { return this.eventModel.byId(id); }

  /** With `replace`, `patch` is the complete former definition of the event (used by revert). */
  _changeEvent(event, patch, { replace = false, allDay = undefined } = {}) {
    const target = this.eventModel.byUid(event._uid);
    if (!target) return null;
    if (replace) Object.assign(target, { raw: {}, allDay });
    this.eventModel.patch(target, patch);
    this.render();
    this._emitEventsChange('update', target);
    return target;
  }

  /** The event behind an element: for a recurring event, the occurrence that was drawn. */
  _findEvent(uid) {
    if (!uid) return null;
    const event = this.eventModel.byUid(uid);
    if (!event || !uid.includes('@')) return event;
    const day = toDate(uid.split('@')[1]);
    return this.eventModel.inRange(day, addDays(day, 1)).find(e => e._uid === uid) || event;
  }

  /** Plain event objects (same shape as the `events` option) reflecting the current state. */
  exportEvents() {
    return this.eventModel.all().map(e => ({
      ...e.raw,
      id: e.id,
      title: e.title,
      ...(e._recur ? {} : { start: new Date(e.start), end: new Date(e.end) }),
      allDay: e.allDay,
      resourceId: e.resourceId,
      ...(e.color != null ? { color: e.color } : {}),
      ...(e.textColor != null ? { textColor: e.textColor } : {}),
    }));
  }

  _emitEventsChange(action, event) {
    if (this.viewOptions.onEventsChange || this._listeners.onEventsChange) this._emit('onEventsChange', this.exportEvents(), { action, event: event || null });
    this._emit('eventsSet', this.getEvents());
  }

  /* ---------- navigation ---------- */

  _setCurrentDate(nextDate, source = 'api') {
    this.currentDate = this._clampDate(startOfDay(nextDate));
    this.render({ resetScroll: this.options.scrollTimeReset });
    this._emit('onDateChange', { date: this.currentDate, source, view: this.currentView });
    this._fetch();
  }

  _yearStep(direction) { return addMonths(this.currentDate, 12 * direction); }

  getDate() { return new Date(this.currentDate); }
  gotoDate(date, source = 'api') {
    const parsed = toDate(date);
    if (isValidDate(parsed)) this._setCurrentDate(parsed, source);
  }
  incrementDate(duration) { this._setCurrentDate(addDuration(this.currentDate, duration)); }
  next() { this._setCurrentDate(stepDate(this.spec, this.currentDate, 1, this.viewOptions), 'next'); }
  prev() { this._setCurrentDate(stepDate(this.spec, this.currentDate, -1, this.viewOptions), 'prev'); }
  nextYear() { this._setCurrentDate(this._yearStep(1), 'nextYear'); }
  prevYear() { this._setCurrentDate(this._yearStep(-1), 'prevYear'); }
  today() { this._setCurrentDate(this.now(), 'today'); }

  changeView(view, date) {
    const spec = resolveView(view, this.options);
    if (!spec) return;
    const mode = spec.type === 'timeline' ? 'timeline' : 'standard';
    if (mode !== this.mode) {
      this.mode = mode;
      this.options.mode = mode;
    }
    this._setView(view);
    const target = date?.start ?? date;
    if (target != null) this.currentDate = this._clampDate(startOfDay(target));
    this.render({ resetScroll: true });
    this._fetch();
  }

  /** Opens a day, week or month, in the view of that length shown in the toolbar when there is one. */
  _zoomTo(date, target) {
    let view = target;
    if (['day', 'week', 'month'].includes(target)) {
      const names = Object.values(this._toolbar('headerToolbar') || {}).join(' ').split(/[\s,]+/).filter(Boolean);
      view = names.find(name => {
        const spec = resolveView(name, this.options);
        return spec?.single && spec.unit === target;
      }) || target;
    }
    this.changeView(view, date);
    this._emit('onDateChange', { date: this.currentDate, source: 'navLink', view: this.currentView });
  }
  zoomTo(date, view = 'day') { this._zoomTo(toDate(date), view); }

  /* ---------- selection ---------- */

  _select(range, jsEvent = null) {
    if (this._selection) this.unselect(jsEvent);
    this._selection = range;
    this.viewObj?.highlight(range, 'ec-highlight-select');
    this._emit('select', { ...rangeInfo(range), jsEvent, view: this.view, resource: null });
  }
  select(start, end) {
    const input = end === undefined && start?.start != null ? start : { start, end };
    const allDay = input.allDay ?? isDateOnly(input.start);
    const from = toDate(input.start);
    const to = input.end != null ? toDate(input.end) : allDay ? addDays(from, 1) : addDuration(from, this.options.slotDuration);
    this._select({ start: from, end: to, allDay });
  }
  unselect(jsEvent = null) {
    if (!this._selection) return;
    this._selection = null;
    this.viewObj?.clear();
    this._emit('unselect', { jsEvent, view: this.view });
  }

  /* ---------- rendering ---------- */

  _toolbar(name) {
    const value = this.viewOptions[name];
    if (value != null || name !== 'headerToolbar') return value;
    return { ...DEFAULT_TOOLBAR, right: this.mode === 'timeline' ? TIMELINE_VIEWS.join(',') : 'month,week,day' };
  }

  _pauseRender(task) {
    this._paused += 1;
    try { task(); } finally {
      this._paused -= 1;
      this._flushRender();
    }
  }
  batchRendering(task) { this._pauseRender(task); }
  _flushRender() {
    if (this._pendingRender && !this._paused && !this._interacting) this.render();
  }
  _flushMounts() {
    const tasks = this._afterMount;
    this._afterMount = [];
    tasks.forEach(task => task());
  }
  _unmount() {
    const tasks = this._beforeUnmount;
    this._beforeUnmount = [];
    tasks.forEach(task => task());
  }

  render({ resetScroll = false } = {}) {
    if (this._destroyed) return;
    if (this._paused || this._interacting) {
      this._pendingRender = true;
      return;
    }
    this._pendingRender = false;
    const focus = this._focusKey();
    const scroll = this._scroller && this._renderedView === this.currentView && !resetScroll
      ? { scrollTop: this._scroller.scrollTop, scrollLeft: this._scroller.scrollLeft } : null;
    closePopover(this);
    this._unmount();
    this._updateView();

    this.el.classList.add('ec');
    this.el.classList.toggle('ec-rtl', this.options.direction === 'rtl');
    this.el.dir = this.options.direction;

    const header = renderToolbar(this, this._toolbar('headerToolbar'), 'header');
    const footer = renderToolbar(this, this._toolbar('footerToolbar'), 'footer');
    this._viewMetrics = null;

    if (this.mode === 'timeline') {
      this.viewObj = null;
      const holder = h('div');
      holder.innerHTML = resourceTimelineView(this);
      this.el.replaceChildren(...[header, ...holder.children, footer].filter(Boolean));
      this._scroller = this.el.querySelector('.ec-timeline');
    } else {
      this.viewObj = VIEWS[this.spec.type](this);
      const { viewClassNames } = this.viewOptions;
      const classes = typeof viewClassNames === 'function' ? viewClassNames({ view: this.view }) : viewClassNames;
      this._scroller = h('div', { class: ['ec-standard-body', `ec-view-${this.spec.type}`, ...[].concat(classes || [])] }, this.viewObj.el);
      this.el.replaceChildren(...[header, this._scroller, footer].filter(Boolean));
      this._applyHeight();
      this.viewObj.fit();
    }

    this._wireScrollSync();
    this._startNowIndicator();
    this._observeSize();
    this.plugins.forEach(plugin => plugin.bind?.(this.el));
    if (this._selection) this.viewObj?.highlight(this._selection, 'ec-highlight-select');

    if (scroll) Object.assign(this._scroller, scroll);
    else this.scrollToTime(this.viewOptions.scrollTime);
    if (focus) this.el.querySelector(focus)?.focus({ preventScroll: true });
    this._flushMounts();

    const viewChanged = this._renderedView !== this.currentView;
    this._renderedView = this.currentView;
    if (viewChanged) this._emit('viewDidMount', { view: this.view, el: this._scroller });
    const { activeStart: start, activeEnd: end } = this.view;
    const key = `${this.currentView}|${+start}|${+end}`;
    if (this._datesKey !== key) {
      this._datesKey = key;
      this._emit('datesSet', { start, end, startStr: formatIso(start), endStr: formatIso(end), timeZone: 'local', view: this.view });
    }
  }

  /** Rendering replaces the elements: keyboard focus goes back to the equivalent one. */
  _focusKey() {
    const active = document.activeElement;
    if (!active || !this.el.contains(active)) return null;
    const { view, action, eventUid } = active.dataset;
    if (view) return `[data-view="${CSS.escape(view)}"]`;
    if (action) return `[data-action="${CSS.escape(action)}"]`;
    return eventUid ? `[data-event-uid="${CSS.escape(eventUid)}"]` : null;
  }

  _applyHeight() {
    const { height, contentHeight, aspectRatio } = this.viewOptions;
    const resolve = value => (typeof value === 'function' ? value() : value);
    const css = value => (typeof value === 'number' ? `${value}px` : value);
    const body = this._scroller;
    const total = resolve(height);
    const content = resolve(contentHeight);
    const fixed = total != null && total !== 'auto';
    const auto = !fixed && (total === 'auto' || content === 'auto');
    this.el.style.height = fixed ? css(total) : '';
    this.el.classList.toggle('ec-fixed-height', fixed);
    body.classList.toggle('ec-auto-height', auto);
    if (fixed || auto) body.style.height = '';
    else if (content != null) body.style.height = css(content);
    else if (aspectRatio && this.el.clientWidth) body.style.height = `${Math.round(this.el.clientWidth / aspectRatio)}px`;
  }

  /** Recomputes sizes, e.g. after the calendar was shown in a tab. */
  updateSize() {
    if (!this.viewObj || this._destroyed || this._interacting) return;
    this._applyHeight();
    this.viewObj.fit();
  }

  _observeSize() {
    if (typeof ResizeObserver === 'undefined' || this._observer) return;
    let last = null;
    let frame = null;
    this._observer = new ResizeObserver(() => {
      const size = `${this.el.clientWidth}x${this.el.clientHeight}`;
      if (size === last) return;
      const first = last == null;
      last = size;
      if (first) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        this.updateSize();
        if (!this._destroyed) this._emit('windowResize', { view: this.view });
      });
    });
    this._observer.observe(this.el);
  }

  scrollToTime(time) {
    if (this.viewObj?.scrollTop) this._scroller.scrollTop = this.viewObj.scrollTop(time);
  }

  _wireScrollSync() {
    if (this.mode !== 'timeline') return;
    const timeline = this.el.querySelector('.ec-timeline');
    const resourceCol = this.el.querySelector('.ec-resource-column');
    const timeHeaderScroller = this.el.querySelector('[data-time-header-scroller]');
    if (!timeline || !resourceCol || !timeHeaderScroller) return;
    timeline.addEventListener('scroll', () => {
      resourceCol.scrollTop = timeline.scrollTop;
      timeHeaderScroller.scrollLeft = timeline.scrollLeft;
    });
  }

  _startNowIndicator() {
    clearInterval(this._nowTimer);
    const update = this.mode === 'timeline' ? () => this._updateTimelineNow() : this.viewObj?.updateNow;
    if (!update) return;
    update();
    this._nowTimer = setInterval(update, 60 * 1000);
  }

  _updateTimelineNow() {
    const metrics = this._viewMetrics;
    const nowEl = this.el.querySelector('.ec-now-line');
    if (!metrics || !nowEl) return;
    const now = this.now();
    const visible = now >= metrics.viewStart && now <= metrics.viewEnd;
    nowEl.style.display = visible ? 'block' : 'none';
    if (visible) nowEl.style.left = `${((now - metrics.viewStart) / (metrics.viewEnd - metrics.viewStart || 1)) * metrics.timelineWidth}px`;
  }

  /* ---------- clicks, hover and keyboard on events ---------- */

  _bindRoot() {
    const find = target => {
      const el = target instanceof Element ? target.closest('.ec-event[data-event-uid]') : null;
      const event = el && this.el.contains(el) ? this._findEvent(el.dataset.eventUid) : null;
      if (!event) return null;
      const resource = event.resourceId != null ? this.resourceModel.byId(event.resourceId) : null;
      return { event, el, view: this.view, resourceId: event.resourceId ?? null, resource };
    };
    const click = ev => {
      const found = find(ev.target);
      if (!found) return;
      this._emit('eventClick', { ...found, jsEvent: ev });
      if (!ev.defaultPrevented && !found.event.url) this.popupApi?.openEvent(this.eventModel.byUid(found.event._uid) || found.event);
    };
    const hover = name => ev => {
      const found = find(ev.target);
      if (found && !found.el.contains(ev.relatedTarget)) this._emit(name, { ...found, jsEvent: ev });
    };
    const key = ev => {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('.ec-event[role="button"]')) {
        ev.preventDefault();
        ev.target.click();
      }
    };
    this._rootListeners = [['click', click], ['mouseover', hover('eventMouseEnter')], ['mouseout', hover('eventMouseLeave')], ['keydown', key]];
    this._rootListeners.forEach(([name, fn]) => this.el.addEventListener(name, fn));
  }

  destroy() {
    if (this._destroyed) return;
    closePopover(this);
    this._unmount();
    this._emit('viewWillUnmount', { view: this.view, el: this._scroller });
    this._destroyed = true;
    clearInterval(this._nowTimer);
    this._observer?.disconnect();
    this.plugins.forEach(plugin => plugin.destroy?.());
    this._rootListeners.forEach(([name, fn]) => this.el.removeEventListener(name, fn));
    this.el.innerHTML = '';
    this.el.classList.remove('ec', 'ec-rtl', 'ec-fixed-height');
    this.el.removeAttribute('dir');
    this.el.style.height = '';
  }

  /* ---------- formatting ---------- */

  formatDate(date, format) { return formatDate(date, format, this.options.locale); }
  formatRange(start, end, format) { return formatRange(start, end, format, this.options.locale); }
  formatIso(date, omitTime) { return formatIso(date, { omitTime }); }
}

CalendarCore.Draggable = Draggable;
CalendarCore.addLocale = addLocale;
CalendarCore.formatDate = (date, format = {}) => formatDate(date, format, format.locale);
CalendarCore.formatRange = (start, end, format = {}) => formatRange(start, end, format, format.locale);

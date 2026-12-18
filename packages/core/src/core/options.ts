// @ts-nocheck
export const DEFAULT_OPTIONS = {
  defaultView: 'month',
  initialView: null,
  locale: 'default',
  direction: 'ltr',
  firstDay: 1,
  resources: [],
  resourceFieldMap: {},
  resourceRowHeight: 44,
  resourceRenderer: null,
  plugins: ['interaction', 'popup'],

  // Layout
  footerToolbar: false,
  customButtons: {},
  buttonText: {},
  buttonHints: {},
  themeSystem: 'standard',
  stickyHeaderDates: true,

  // Dates
  weekends: true,
  hiddenDays: [],
  fixedWeekCount: false,
  showNonCurrentDates: true,
  weekNumbers: false,
  weekNumberCalculation: 'ISO',
  navLinks: false,
  nowIndicator: false,
  dayHeaders: true,
  allDaySlot: true,
  slotDuration: '00:30:00',
  slotMinTime: '00:00:00',
  slotMaxTime: '24:00:00',
  scrollTime: '06:00:00',
  scrollTimeReset: true,
  slotEventOverlap: true,
  listDaySideFormat: { weekday: 'long' },
  listDayFormat: { year: 'numeric', month: 'long', day: 'numeric' },
  multiMonthMaxColumns: 3,
  multiMonthMinWidth: 350,

  // Events
  events: [],
  eventSources: [],
  lazyFetching: true,
  startParam: 'start',
  endParam: 'end',
  timeZoneParam: 'timeZone',
  defaultAllDayEventDuration: { days: 1 },
  defaultTimedEventDuration: '01:00:00',
  forceEventDuration: false,
  nextDayThreshold: '00:00:00',
  eventOrder: 'start,-duration,allDay,title',
  eventDisplay: 'block',
  eventColor: '#3b82f6',
  eventTextColor: '#ffffff',
  displayEventTime: true,
  dayMaxEvents: 3,
  moreLinkClick: 'popover',

  // Interaction
  editable: true,
  eventResizableFromStart: false,
  eventDragMinDistance: 5,
  dragRevertDuration: 300,
  dragScroll: true,
  longPressDelay: 600,
  selectable: false,
  selectMirror: false,
  selectMinDistance: 0,
  unselectAuto: true,
  unselectCancel: '',
  droppable: false,
  allDayMaintainDuration: false,
};

// FullCalendar v3/v4 names, and older EasyCal names, read as their current equivalent.
const ALIASES = {
  header: 'headerToolbar',
  footer: 'footerToolbar',
  defaultDate: 'initialDate',
  minTime: 'slotMinTime',
  maxTime: 'slotMaxTime',
  columnHeader: 'dayHeaders',
  columnHeaderFormat: 'dayHeaderFormat',
  eventLimitText: 'moreLinkText',
  eventLimitClick: 'moreLinkClick',
  allDayDefault: 'defaultAllDay',
  noEventsMessage: 'noEventsText',
  datesRender: 'datesSet',
  viewSkeletonRender: 'viewDidMount',
  eventDestroy: 'eventWillUnmount',
  timeGridEventMinHeight: 'eventMinHeight',
  eventDrag: 'eventDrop',
  onEventClick: 'eventClick',
  onDateClick: 'dateClick',
};

export function normalizeOptions(input = {}) {
  const options = { ...input };
  Object.entries(ALIASES).forEach(([old, name]) => {
    if (options[old] == null) return;
    if (options[name] == null) options[name] = options[old];
    else if (typeof options[old] === 'function' && options[old] !== options[name]) {
      const [a, b] = [options[name], options[old]];
      options[name] = (...args) => { a(...args); return b(...args); };
    }
    delete options[old];
  });
  if (options.eventLimit != null) {
    if (typeof options.eventLimit === 'number') options.dayMaxEventRows = options.eventLimit;
    else options.dayMaxEvents = options.eventLimit;
    delete options.eventLimit;
  }
  if (options.dayMaxEventRows != null && options.dayMaxEvents === undefined) options.dayMaxEvents = false;
  if (options.isRTL != null || options.dir != null) {
    options.direction = options.isRTL || options.dir === 'rtl' ? 'rtl' : 'ltr';
    delete options.isRTL;
    delete options.dir;
  }
  // moment-style format strings of v3 cannot be interpreted: fall back to the defaults.
  ['titleFormat', 'dayHeaderFormat', 'eventTimeFormat', 'slotLabelFormat', 'columnFormat'].forEach(key => {
    if (typeof options[key] === 'string') delete options[key];
  });
  if (options.views) {
    options.views = Object.fromEntries(Object.entries(options.views).map(([name, value]) => [name, normalizeOptions(value || {})]));
  }
  return options;
}

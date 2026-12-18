import {
  forwardRef,
  isValidElement,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import OmniCalendarCore from '@somniyat/omnicalendar';

export type OmniCalendarEventInfo = {
  date?: Date;
  resourceId?: string | null;
  event?: unknown;
  [key: string]: unknown;
};

export type OmniCalendarResourceFieldMap = {
  /** Field read as the resource id. Default: `id`. */
  id?: string;
  /** Field read as the resource label. Default: `title`. */
  label?: string;
};

export type OmniCalendarEventsChangeInfo = {
  action: 'add' | 'update' | 'remove';
  event: any;
};

export type OmniCalendarResourceRenderer = (resource: any) => ReactNode | HTMLElement | string;

export type OmniCalendarEventFormContext = {
  mode: 'create' | 'edit';
  event?: any;
  date?: Date;
  resourceId?: string | null;
  save: (data?: any) => void;
  update: (data?: any) => void;
  delete: () => void;
  close: () => void;
};

export type OmniCalendarProps = {
  initialDate?: string | Date;
  /** View used on mount (ignored when `view` is set). */
  initialView?: string;
  /** Controlled view: changing it calls `changeView` on the calendar. */
  view?: string;
  mode?: 'standard' | 'timeline';
  /**
   * An array, a JSON feed URL, a function (info, success, failure) or an event source object.
   * Keep the same reference between renders (useMemo / useCallback): a new one reloads the events.
   */
  events?: any;
  eventSources?: any[];
  className?: string;
  style?: CSSProperties;
  resources?: any[];
  resourceRenderer?: OmniCalendarResourceRenderer;
  resourceFieldMap?: OmniCalendarResourceFieldMap;
  eventFormRenderer?: (context: OmniCalendarEventFormContext) => ReactNode;
  onDateChange?: (info: OmniCalendarEventInfo) => void;
  dateClick?: (info: OmniCalendarEventInfo) => void;
  eventClick?: (info: OmniCalendarEventInfo) => void;
  eventDrop?: (info: OmniCalendarEventInfo) => void;
  eventResize?: (info: OmniCalendarEventInfo) => void;
  /** Called after the popup, drag/resize or the ref API adds, updates or removes an event. */
  onEventsChange?: (events: any[], info: OmniCalendarEventsChangeInfo) => void;
  [key: string]: any;
};

export type OmniCalendarRef = {
  getInstance: () => any;
  prev: () => void;
  next: () => void;
  today: () => void;
  gotoDate: (date: string | Date, source?: string) => void;
  changeView: (view: string) => void;
  addEvent: (event: unknown) => unknown;
  removeEvent: (id: string) => void;
  updateEvent: (id: string, patch: unknown) => unknown;
  getEvents: () => unknown[];
  refetchEvents: () => void;
  select: (start: string | Date | object, end?: string | Date) => void;
  unselect: () => void;
};

/** Local calendar day: toISOString() would give the day before, east of Greenwich. */
function localDay(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function normalizeDate(value: string | Date): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return localDay(date);
}

function normalizeInfo(info: OmniCalendarEventInfo) {
  return {
    ...info,
    resourceId: info?.resourceId ?? null,
  };
}

function toCoreResourceRenderer(renderer?: OmniCalendarResourceRenderer) {
  if (typeof renderer !== 'function') return undefined;

  return (resource: any) => {
    const result = renderer(resource);
    if (typeof result === 'string' || result instanceof HTMLElement) return result;
    if (result == null || typeof result === 'boolean') return '';
    if (isValidElement(result)) return renderToStaticMarkup(result);
    return String(result);
  };
}

function toCoreEventFormRenderer(renderer?: (context: OmniCalendarEventFormContext) => ReactNode) {
  if (typeof renderer !== 'function') return undefined;

  return (context: OmniCalendarEventFormContext) => {
    const result = renderer(context);
    if (typeof result === 'string' || result instanceof HTMLElement) return result;
    if (result == null || typeof result === 'boolean') return '';
    if (isValidElement(result)) return renderToStaticMarkup(result);
    return String(result);
  };
}

/** Options of the core that return content: React elements are rendered to static markup. */
const CONTENT_HOOKS = [
  'eventContent', 'dayCellContent', 'dayHeaderContent', 'slotLabelContent', 'slotLaneContent', 'weekNumberContent',
  'allDayContent', 'moreLinkContent', 'noEventsContent', 'nowIndicatorContent',
];

function toCoreContent(value: any): any {
  if (typeof value === 'function') return (...args: any[]) => toCoreContent(value(...args));
  return isValidElement(value) ? { html: renderToStaticMarkup(value) } : value;
}

function contentOptions(props: OmniCalendarProps) {
  const options: Record<string, any> = {};
  CONTENT_HOOKS.forEach(name => { if (props[name] != null) options[name] = toCoreContent(props[name]); });
  return options;
}

function buildBoundOptions(propsRef: React.MutableRefObject<OmniCalendarProps>, lastAppliedDateRef: React.MutableRefObject<string | null>) {
  const { view, ...rest } = propsRef.current;
  return {
    ...rest,
    ...contentOptions(propsRef.current),
    initialView: view ?? rest.initialView,
    resourceRenderer: toCoreResourceRenderer(propsRef.current.resourceRenderer),
    eventFormRenderer: toCoreEventFormRenderer(propsRef.current.eventFormRenderer),
    onDateChange: (info: OmniCalendarEventInfo) => {
      if (info?.date instanceof Date && !Number.isNaN(info.date.getTime())) {
        lastAppliedDateRef.current = localDay(info.date);
      }
      propsRef.current.onDateChange?.(normalizeInfo(info));
    },
    dateClick: (info: OmniCalendarEventInfo) => propsRef.current.dateClick?.(normalizeInfo(info)),
    // Left out when absent, so that events without a handler do not look clickable.
    eventClick: propsRef.current.eventClick ? (info: OmniCalendarEventInfo) => propsRef.current.eventClick?.(normalizeInfo(info)) : undefined,
    eventDrop: (info: OmniCalendarEventInfo) => propsRef.current.eventDrop?.(normalizeInfo(info)),
    eventResize: (info: OmniCalendarEventInfo) => propsRef.current.eventResize?.(normalizeInfo(info)),
    onEventsChange: (events: any[], info: OmniCalendarEventsChangeInfo) => propsRef.current.onEventsChange?.(events, info),
  };
}

const OmniCalendar = forwardRef<OmniCalendarRef, OmniCalendarProps>(function OmniCalendar(props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<any>(null);
  const propsRef = useRef<OmniCalendarProps>(props);
  const lastAppliedDateRef = useRef<string | null>(null);
  const lastEventsRef = useRef<any>(undefined);
  const lastSourcesRef = useRef<any[] | undefined>(undefined);
  const lastResourcesRef = useRef<any[] | undefined>(undefined);
  const lastModeRef = useRef<string | undefined>(props.mode);

  propsRef.current = props;

  useImperativeHandle(ref, () => ({
    getInstance: () => instanceRef.current,
    prev: () => instanceRef.current?.prev?.(),
    next: () => instanceRef.current?.next?.(),
    today: () => instanceRef.current?.today?.(),
    gotoDate: (date, source) => instanceRef.current?.gotoDate?.(date, source),
    changeView: (view) => instanceRef.current?.changeView?.(view),
    addEvent: (event) => instanceRef.current?.addEvent?.(event),
    removeEvent: (id) => instanceRef.current?.removeEvent?.(id),
    updateEvent: (id, patch) => instanceRef.current?.updateEvent?.(id, patch),
    getEvents: () => instanceRef.current?.getEvents?.() || [],
    refetchEvents: () => instanceRef.current?.refetchEvents?.(),
    select: (start, end) => instanceRef.current?.select?.(start, end),
    unselect: () => instanceRef.current?.unselect?.(),
  }), []);

  useEffect(() => {
    if (!containerRef.current) return;

    instanceRef.current = new (OmniCalendarCore as any)(containerRef.current, buildBoundOptions(propsRef, lastAppliedDateRef));
    lastEventsRef.current = propsRef.current.events;
    lastSourcesRef.current = propsRef.current.eventSources;
    lastResourcesRef.current = propsRef.current.resources;

    return () => {
      instanceRef.current?.destroy?.();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance?.setOptions) return;

    const options: Record<string, any> = buildBoundOptions(propsRef, lastAppliedDateRef);
    // Only reload events/resources when their reference changed: reloading on every render
    // would wipe drags, resizes and popup edits made inside the calendar.
    if (props.events === lastEventsRef.current && props.eventSources === lastSourcesRef.current) {
      delete options.events;
      delete options.eventSources;
    } else {
      lastEventsRef.current = props.events;
      lastSourcesRef.current = props.eventSources;
    }
    if (props.resources === lastResourcesRef.current) delete options.resources;
    else lastResourcesRef.current = props.resources;
    delete options.initialView;

    instance.setOptions(options);
  }, [props]);

  useEffect(() => {
    const instance = instanceRef.current;
    const modeChanged = lastModeRef.current !== props.mode;
    lastModeRef.current = props.mode;
    if (!instance?.changeView) return;

    // setOptions resets the view to the first allowed one when the mode changes.
    const target = props.view ?? (modeChanged ? props.initialView : undefined);
    if (target && target !== instance.currentView) instance.changeView(target);
  }, [props.view, props.mode]);

  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance?.gotoDate || props.initialDate == null) return;

    const normalized = normalizeDate(props.initialDate);
    if (!normalized || normalized === lastAppliedDateRef.current) return;

    const nextDate = props.initialDate instanceof Date ? props.initialDate : new Date(props.initialDate);
    lastAppliedDateRef.current = normalized;
    instance.gotoDate(nextDate);
  }, [props.initialDate]);

  return <div ref={containerRef} className={props.className} style={props.style} />;
});

export default OmniCalendar;

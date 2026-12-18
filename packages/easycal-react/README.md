# @somniyat/omnicalendar-react

> Based on [`@brinda_yawa/easycal-react`](https://www.npmjs.com/package/@brinda_yawa/easycal-react) (MIT), and published separately from it.

React wrapper for `@somniyat/omnicalendar`.

## Installation

```bash
npm install @somniyat/omnicalendar @somniyat/omnicalendar-react
```

> `react` and `react-dom` 18+ are required peer dependencies.

## Usage

```tsx
import { OmniCalendar } from '@somniyat/omnicalendar-react';
import '@somniyat/omnicalendar/style.css';

export default function CalendarPage() {
  return (
    <OmniCalendar
      mode="timeline"
      defaultView="resourceTimelineWeek"
      resources={[
        { id: 'a', title: 'Room A' },
        { id: 'b', title: 'Room B' },
      ]}
      events={[
        {
          id: 'evt-1',
          title: 'Team Meeting',
          start: '2026-03-31T10:00:00',
          end: '2026-03-31T11:00:00',
          resourceId: 'a',
        },
      ]}
    />
  );
}
```

## Event Form Customization

`eventFormRenderer` accepts JSX/ReactNode. It is converted to static markup for the core popup while OmniCalendar retains internal save/update/delete behavior.

```tsx
<OmniCalendar
  mode="timeline"
  defaultView="resourceTimelineDay"
  eventFormRenderer={(context) => (
    <form data-ec-form style={{ display: 'grid', gap: 10 }}>
      <h3>{context.mode === 'edit' ? 'Edit event' : 'Create event'}</h3>
      <input name="title" defaultValue={(context.event as any)?.title || ''} placeholder="Title" required />
      <input name="start" type="datetime-local" required />
      <input name="end" type="datetime-local" required />
      <select name="resourceId" />
      <p className="ec-popup-error" hidden />
      {context.mode === 'edit' && (
        <button type="button" data-ec-action="delete">Delete</button>
      )}
      <button type="button" data-ec-action="cancel">Cancel</button>
      <button type="submit" data-ec-action={context.mode === 'edit' ? 'update' : 'save'}>
        {context.mode === 'edit' ? 'Update' : 'Save'}
      </button>
    </form>
  )}
/>
```

### Context Object Explained

```ts
type OmniCalendarEventFormContext = {
  mode: 'create' | 'edit';
  event?: any;
  date?: Date;
  resourceId?: string | null;
  save: (data?: any) => void;
  update: (data?: any) => void;
  delete: () => void;
  close: () => void;
};
```

- `dateClick` opens create mode with `date` + `resourceId`.
- `eventClick` opens edit mode with `event`.
- `resourceId` payloads are normalized across core and React callbacks.

## Hooks

- `dateClick(info)`
- `eventClick(info)`
- `eventDrop(info)`
- `eventResize(info)`
- `onDateChange(info)`
- `onEventsChange(events, info)`: called when the popup, a drag/resize or the ref API adds, updates or removes an event. `events` is the full current list (plain objects, `start`/`end` as `Date`); `info` is `{ action: 'add' | 'update' | 'remove', event }`.

All can be passed as React props and remain synced without re-initializing the core instance.

## Views: `initialView` and `view`

- `initialView` (or `defaultView`): view used on mount.
- `view`: controlled view. Whenever `view` (or `mode`) changes, the wrapper calls `changeView` on the calendar. When `mode` changes without `view`, `initialView` is applied again (otherwise the core falls back to the first allowed view).
- The calendar's own toolbar buttons still switch views; pass `view` only if you want React to drive it.

```tsx
const [view, setView] = useState('week');

<OmniCalendar view={view} events={events} />
<button onClick={() => setView('month')}>Month</button>
```

## Events and state

`events` and `resources` are reloaded into the calendar **only when their reference changes**. Re-rendering the parent with the same array keeps drags, resizes and popup edits. To keep React in sync, use `onEventsChange`:

```tsx
const [events, setEvents] = useState(initialEvents);

<OmniCalendar
  events={events}
  onEventsChange={(next) => setEvents(next)}
/>
```

Passing a new array (for example after fetching from an API) replaces the calendar's events.

## Event sources and content in JSX

`events` also accepts a function or a JSON feed URL, and every core option can be passed as a prop. Keep the function stable with `useCallback`: a new reference reloads the events.

```tsx
const load = useCallback((info, success, failure) => {
  fetchEvents(info.start, info.end).then(success, failure);
}, []);

<OmniCalendar events={load} eventContent={({ event }) => <b>{event.title}</b>} />
```

JSX returned by `eventContent`, `dayCellContent`, `dayHeaderContent` and the other `*Content` options is rendered to static markup: handlers such as `onClick` inside it do not run. Use `eventClick` instead.

## Resources and `resourceFieldMap`

`resourceFieldMap` only supports `id` and `label`:

- `id` defaults to `id`.
- `label` defaults to `title` (then falls back to `label`, `name`, and the id).

```tsx
<OmniCalendar
  mode="timeline"
  resources={[{ code: 'R1', name: 'Room 1' }]}
  resourceFieldMap={{ id: 'code', label: 'name' }}
/>
```

## Demo patterns

### Resource-aware creation

```tsx
<OmniCalendar
  mode="timeline"
  defaultView="resourceTimelineWeek"
  dateClick={(info) => console.log('create on resource', info.resourceId)}
/>
```

### Edit + delete

```tsx
<OmniCalendar
  eventClick={(info) => console.log('editing', info.event)}
  eventFormRenderer={(ctx) => (
    <div>
      <button type="button" data-ec-action="delete">Delete</button>
      <button type="button" data-ec-action="close">Close</button>
    </div>
  )}
/>
```

## Ref / imperative API

```tsx
const ref = useRef<OmniCalendarRef>(null);

ref.current?.next();
ref.current?.gotoDate('2026-04-10');
ref.current?.changeView('resourceTimelineDay');
ref.current?.refetchEvents();
ref.current?.select('2026-04-10');
ref.current?.getInstance(); // the core calendar
```

## Build

From repository root:

```bash
pnpm --filter @somniyat/omnicalendar-react build
```

## License

MIT

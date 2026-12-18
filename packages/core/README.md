# @somniyat/omnicalendar

> Based on [`@brinda_yawa/easycal`](https://www.npmjs.com/package/@brinda_yawa/easycal) (MIT), and published separately from it.

A lightweight, zero-dependency JavaScript calendar library with:

- `mode: 'standard'` for month, week, day, list and year views, with FullCalendar-style options
- `mode: 'timeline'` for `resourceTimelineDay`, `resourceTimelineWeek`, and `resourceTimelineMonth`
- Built-in event form logic that can now be fully customized

## Installation

```bash
npm install @somniyat/omnicalendar
```

## Quick start

```js
import OmniCalendar from '@somniyat/omnicalendar';
import '@somniyat/omnicalendar/style.css';

const cal = new OmniCalendar('#calendar', {
  mode: 'standard',
  defaultView: 'month',
  events: []
});
```

## Without a bundler

`dist/omnicalendar.global.js` is a plain script that defines `window.OmniCalendar`:

```html
<link rel="stylesheet" href="omnicalendar.css">
<script src="omnicalendar.global.js"></script>
<script>
  const cal = new OmniCalendar('#calendar', { plugins: ['interaction'], locale: 'fr', events: '/api/events' });
</script>
```

Do not load `omnicalendar.cjs` with a `<script>` tag: it expects `module`.

## Coming from FullCalendar

Option, callback and view names follow FullCalendar v6. The main v3/v4 names are accepted too: `header`, `eventLimit`, `defaultDate`, `defaultView`, `minTime`, `maxTime`, `eventRender`, `columnHeaderFormat`... (v3 moment format strings are ignored; use `Intl` format objects.)

| Topic | Supported |
| --- | --- |
| Toolbar | `headerToolbar`, `footerToolbar`, `customButtons`, `buttonText`, `buttonHints`, `titleFormat` |
| Dates | `initialDate`, `firstDay`, `hiddenDays`, `weekends`, `validRange`, `fixedWeekCount`, `showNonCurrentDates`, `weekNumbers`, `navLinks`, `nowIndicator`, `businessHours` |
| Time grid | `slotDuration`, `slotMinTime`, `slotMaxTime`, `scrollTime`, `slotLabelFormat`, `slotEventOverlap`, `allDaySlot` |
| Size | `height`, `contentHeight`, `aspectRatio`, `direction: 'rtl'` |
| Event sources | array, function (callback or promise), JSON feed URL, `eventSources`, `extraParams`, `lazyFetching`, `loading`, `eventSourceFailure` |
| Events | recurring (`daysOfWeek`, `startTime`, `startRecur`...), `groupId`, `display: 'background'` / `'inverse-background'`, `url`, `extendedProps`, colors, `classNames` |
| Many events | `dayMaxEvents` (number, or `true` to fit the height), `dayMaxEventRows`, `moreLinkClick`, popover |
| Interaction | drag, resize, `eventResizableFromStart`, `dateClick`, `selectable`, `eventOverlap`, `eventConstraint`, `eventAllow`, `selectAllow`, `droppable` with `OmniCalendar.Draggable` |
| Render hooks | `eventContent`, `eventClassNames`, `eventDidMount`, `eventWillUnmount`, and the same for `dayCell`, `dayHeader`, `slotLabel`... |
| Languages | English, French, German, Italian; others with `OmniCalendar.addLocale('es', { today: 'Hoy' })`. Dates use `Intl` in any language. |

### Not supported

- Named time zones and `timeZone: 'UTC'`: everything is in the browser's local time.
- RRule, iCalendar and Google Calendar plugins.
- Dragging an event from one calendar to another.
- Resources in vertical time grids and in day grids. Resources exist in the timeline views only.
- Detailed TypeScript types for the core options.

### Defaults that differ from FullCalendar

`editable: true`, `dayMaxEvents: 3`, `fixedWeekCount: false`, `firstDay: 1`, `scrollTime: '06:00:00'`, and the `popup` plugin, which opens a create/edit form on click. For a read-only calendar use `plugins: ['interaction']` and `editable: false`.

## Event sources

```js
const cal = new OmniCalendar('#calendar', {
  events(info, success, failure) {
    load(info.start, info.end).then(success, failure);
  },
  loading: isLoading => spinner(isLoading),
  eventSourceFailure: error => showError(error),
});

cal.refetchEvents(); // after a filter change
```

`info.end` is exclusive. The function runs again when the displayed range leaves the one already loaded. An answer that arrives after a newer request is ignored.

## Custom event content

Text is always escaped. Return `{ html }` or `{ domNodes }` to insert markup, and escape your own data in `html`:

```js
eventContent: ({ event, timeText }) => {
  const el = document.createElement('b');
  el.textContent = `${timeText} ${event.title}`;
  return { domNodes: [el] };
}
```

## Upgrading from `@brinda_yawa/easycal` 1.0

- The class, the global variable and the React component are named `OmniCalendar` instead of `EasyCal`. CSS classes keep the `ec-` prefix.
- An event without an end lasts 1 hour (`defaultTimedEventDuration`); it used to run until the end of the day. An end that is not after the start is ignored.
- `'2026-12-16'` is read as a local, all-day date.
- `selectable` is `false` by default (it had no effect before).
- The classes already on the host element are kept.
- `month`, `week` and `day` now render through the new views: check any CSS that targeted the internal `ec-*` classes.

## Event Form Customization

Use `eventFormRenderer` to override create/edit form UI while keeping OmniCalendar's internal create/update/delete logic:

```js
const cal = new OmniCalendar('#calendar', {
  mode: 'timeline',
  defaultView: 'resourceTimelineWeek',
  eventFormRenderer: (context) => {
    return `
      <form data-ec-form>
        <h3>${context.mode === 'edit' ? 'Edit event' : 'Create event'}</h3>
        <input name="title" value="${context.event?.title || ''}" placeholder="Title" required />
        <input name="start" type="datetime-local" required />
        <input name="end" type="datetime-local" required />
        <select name="resourceId"></select>
        <p class="ec-popup-error" hidden></p>
        <button type="button" data-ec-action="cancel">Cancel</button>
        ${context.mode === 'edit' ? '<button type="button" data-ec-action="delete">Delete</button>' : ''}
        <button type="submit" data-ec-action="${context.mode === 'edit' ? 'update' : 'save'}">
          ${context.mode === 'edit' ? 'Update' : 'Save'}
        </button>
      </form>
    `;
  }
});
```

### Context Object Explained

`eventFormRenderer` receives:

```ts
{
  mode: 'create' | 'edit',
  event?: EventObject,
  date?: Date,
  resourceId?: string,
  save: (data?) => void,
  update: (data?) => void,
  delete: () => void,
  close: () => void,
}
```

Behavior:

- `dateClick` opens **create mode** with prefilled `date` and `resourceId`.
- `eventClick` opens **edit mode** with the selected `event`.
- `resourceId` is normalized and passed in standard/timeline payloads.
- Internal event lifecycle stays centralized in OmniCalendar (`addEvent`, `updateEvent`, `removeEvent`).

## Event hooks

All hooks are supported and normalized:

- `dateClick(info)` (alias: `onDateClick`)
- `eventClick(info)` (alias: `onEventClick`)
- `eventDrop(info)` (alias: `eventDrag`)
- `onDateChange(info)`
- `onEventsChange(events, info)`: called after an event is added, updated or removed, whether from the popup, a drag/resize or the API (`addEvent`, `updateEvent`, `removeEvent`). `events` is the full current list as plain objects (same shape as the `events` option, with `start`/`end` as `Date`). `info` is `{ action: 'add' | 'update' | 'remove', event }`. It is **not** called when events are loaded through the `events` option, an event source or `setOptions`.

```js
const cal = new OmniCalendar('#calendar', {
  events,
  onEventsChange: (events, { action }) => saveToServer(events),
});
```

## Views

| Names | Aliases |
| --- | --- |
| `dayGridMonth`, `dayGridWeek`, `dayGridDay`, `dayGridYear` | `month`, `basicWeek`, `basicDay` |
| `timeGridWeek`, `timeGridDay` | `week`, `agendaWeek`, `day`, `agendaDay` |
| `listDay`, `listWeek`, `listMonth`, `listYear` | `list` (week) |
| `multiMonthYear` | `year` |
| `resourceTimelineDay`, `resourceTimelineWeek`, `resourceTimelineMonth` | needs `mode: 'timeline'` |

Custom views: `views: { fourDays: { type: 'timeGrid', duration: { days: 4 }, buttonText: '4 days' } }`. Options set under `views.<name>` (or `views.dayGrid`, `views.week`...) apply to that view only.

- The first view comes from `initialView` (or `defaultView`); if it is not allowed in the current mode, the first allowed view is used.
- There is no `view` option: change the view with `cal.changeView(name)`. Changing `mode` with `setOptions` resets the view to the first allowed one, so call `changeView` afterwards if needed.
- The month view shows every event that overlaps the day, including timed events (e.g. 09:00–11:00).

## Resource Basics

Resources work out of the box with a minimal structure:

```js
const cal = new OmniCalendar('#calendar', {
  mode: 'timeline',
  defaultView: 'resourceTimelineDay',
  resources: [
    { id: 'room-a', title: 'Room A' },
    { id: 'room-b', title: 'Room B' }
  ]
});
```

## Custom Resource Structure

Resources are fully flexible. You can pass any shape (including nested `children`) as long as each resource resolves to a stable id.

```js
const resources = [
  { id: 'a', label: 'Room A', icon: '🏢', description: 'Main hall' },
  { id: 'b', name: 'Room B', capacity: 50, type: 'conference' },
  {
    id: 'c',
    name: 'Floor C',
    children: [
      { id: 'c1', name: 'Room C1', capacity: 16 }
    ]
  }
];
```

## `resourceFieldMap`

Maps your resource fields to the ones OmniCalendar reads. Only two keys are supported:

| Key | Default | Description |
| --- | --- | --- |
| `id` | `id` | Field used as the resource id (matched with `event.resourceId`). |
| `label` | `title` | Field used as the displayed label. If missing, OmniCalendar falls back to `title`, `label`, `name`, then the id. |

```js
new OmniCalendar('#calendar', {
  mode: 'timeline',
  resources: [{ code: 'R1', name: 'Room 1' }],
  resourceFieldMap: { id: 'code', label: 'name' },
});
```

## `resourceRenderer`

Use `resourceRenderer` to fully control each resource row cell:

```js
const cal = new OmniCalendar('#calendar', {
  mode: 'timeline',
  defaultView: 'resourceTimelineWeek',
  resources,
  resourceRenderer: (resource) => {
    return `
      <div class="my-resource">
        <span>${resource.icon || ''}</span>
        <strong>${resource.label || resource.title || resource.name}</strong>
        <small>${resource.description || ''}</small>
      </div>
    `;
  }
});
```

`resourceRenderer` supports returning either:

- `string` (HTML string)
- `HTMLElement`

## Best practices

- Keep resource ids stable across renders (`resourceId` matching depends on this).
- Keep custom renderers lightweight.
- Use `resourceFieldMap` for API adaptation.
- In custom forms, prefer `data-ec-form` + `data-ec-action` to reuse built-in validation + persistence.

## API

```js
cal.addEvent(event)
cal.removeEvent(id)
cal.updateEvent(id, patch)
cal.getEvents()        // normalized internal events
cal.exportEvents()     // plain event objects (same as onEventsChange)
cal.getEventById(id)   // has setProp, setDates, setStart, setEnd, moveDates, remove...
cal.addEventSource(source)
cal.getEventSourceById(id)
cal.refetchEvents()
cal.changeView(viewName, date)
cal.next()
cal.prev()
cal.today()
cal.gotoDate(date)
cal.incrementDate(duration)
cal.select(start, end)
cal.unselect()
cal.setOption(name, value)
cal.on(name, handler)
cal.off(name, handler)
cal.updateSize()       // after the container was hidden or resized by script
cal.destroy()
```

## Tests

```bash
pnpm --filter @somniyat/omnicalendar build
pnpm --filter @somniyat/omnicalendar test
```

The tests drive the built file in an installed Chrome through `puppeteer-core`.

## License

MIT

// @ts-nocheck
import { formatIso, MS } from '../core/timeUtils';

/** Interactions of the resource timeline. The other views are handled by pointerPlugin. */
export default function interactionPlugin(calendar) {
  function parseCell(cell) {
    return {
      date: new Date(cell.dataset.date),
      resourceId: cell.dataset.resourceId,
    };
  }

  function bindCellClicks(root) {
    root.querySelectorAll('.ec-grid-cell').forEach(cell => {
      cell.onclick = e => {
        const { date, resourceId } = parseCell(cell);
        const resource = calendar.resourceModel.byId(resourceId);
        const payload = { date, resourceId: resourceId || null, resource, el: cell, jsEvent: e };
        calendar._emit('dateClick', { ...payload, dateStr: formatIso(date), allDay: false, dayEl: cell, view: calendar.view });
        if (!e.defaultPrevented) calendar.popupApi?.open(date, resourceId);
      };
    });
  }

  function bindDrag(root) {
    if (!calendar.options.editable) return;

    root.querySelectorAll('.ec-event').forEach(el => {
      el.ondragstart = ev => {
        ev.dataTransfer.setData('event-id', el.dataset.eventUid);
      };
    });

    root.querySelectorAll('.ec-grid-cell').forEach(cell => {
      cell.ondragover = e => e.preventDefault();
      cell.ondrop = e => {
        e.preventDefault();
        const id = e.dataTransfer.getData('event-id');
        const event = calendar.eventModel.byUid(id);
        if (!event) return;

        const { date, resourceId } = parseCell(cell);
        const duration = event.end - event.start;
        const oldEvent = event._clone();
        const updated = calendar._changeEvent(event, {
          start: date,
          end: new Date(date.getTime() + duration),
          resourceId,
        });

        if (updated) {
          const resource = calendar.resourceModel.byId(resourceId);
          const payload = {
            event: updated, oldEvent, date, resourceId: resourceId || null, resource, relatedEvents: [], jsEvent: e, view: calendar.view,
            revert: () => calendar._changeEvent(updated, { start: oldEvent.start, end: oldEvent.end, resourceId: oldEvent.resourceId }),
          };
          calendar._emit('eventDrop', payload);
          calendar._emit('eventChange', payload);
        }
      };
    });
  }

  function bindResize(root) {
    if (!calendar.options.editable) return;
    const metrics = calendar._viewMetrics;
    if (!metrics) return;

    root.querySelectorAll('.ec-resize-handle').forEach(handle => {
      handle.onmousedown = startEvent => {
        startEvent.preventDefault();
        startEvent.stopPropagation();

        const eventEl = handle.closest('.ec-event');
        const original = calendar.eventModel.byUid(eventEl.dataset.eventUid);
        if (!original) return;

        const originX = startEvent.clientX;
        const originEnd = original.end;
        const pxPerMs = metrics.timelineWidth / (metrics.viewEnd - metrics.viewStart || 1);

        const move = moveEvent => {
          const deltaPx = moveEvent.clientX - originX;
          const deltaMs = deltaPx / pxPerMs;
          const snappedMs = Math.round(deltaMs / (metrics.slotDurationMinutes * MS.minute)) * metrics.slotDurationMinutes * MS.minute;
          const newEnd = new Date(originEnd.getTime() + snappedMs);
          if (newEnd <= original.start) return;

          const updated = calendar._changeEvent(original, { end: newEnd });
          if (updated) calendar._emit('eventResize', { event: updated, end: newEnd, view: calendar.view, jsEvent: moveEvent });
        };

        const up = () => {
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
        };

        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
      };
    });
  }

  return {
    bind(root) {
      if (calendar.mode !== 'timeline') return;
      bindCellClicks(root);
      bindDrag(root);
      bindResize(root);
    },
  };
}

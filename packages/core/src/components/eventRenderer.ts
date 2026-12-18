// @ts-nocheck
import { escapeHtml as esc } from '../core/dom';

export function renderTimelineEvent(item, options) {
  const { event, leftPx, widthPx, topPx, compact } = item;
  const color = event.color || options.eventColor || '#3b82f6';
  const cls = esc(['ec-event', compact && 'ec-event-compact', ...(event.classNames || [])].filter(Boolean).join(' '));
  return `<div class="${cls}" draggable="${options.editable ? 'true' : 'false'}" data-event-id="${esc(event.id)}" data-event-uid="${event._uid}" data-resource-id="${esc(event.resourceId)}" style="left:${leftPx}px;width:${widthPx}px;top:${topPx}px;background:${esc(color)};color:${esc(event.textColor || options.eventTextColor || '#fff')}"><span class="ec-event-title">${esc(event.title)}</span>${options.editable ? '<span class="ec-resize-handle" data-resize="1"></span>' : ''}</div>`;
}

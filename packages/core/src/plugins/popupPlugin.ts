// @ts-nocheck
import { escapeHtml as esc } from '../core/dom';

function ensurePopup() {
  let popup = document.querySelector('.ec-popup-overlay');
  if (popup) return popup;

  popup = document.createElement('div');
  popup.className = 'ec-popup-overlay';
  popup.innerHTML = `
    <div class="ec-popup" role="dialog" aria-modal="true">
      <div class="ec-popup-body"></div>
    </div>
  `;
  document.body.appendChild(popup);
  return popup;
}

function toDatetimeLocalValue(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function defaultFormMarkup(context, resources, isTimeline, t, fallbackColor) {
  const isEdit = context.mode === 'edit';
  const selectedResourceId = context.resourceId || resources[0]?._id || '';

  return `
    <form class="ec-popup-form" data-ec-form>
      <h3 class="ec-popup-title">${esc(isEdit ? t.edit : t.create)}</h3>

      <label class="ec-popup-field">
        <span>${esc(t.title)}</span>
        <input name="title" type="text" value="${esc(context.event?.title)}" placeholder="${esc(t.titlePlaceholder)}" required />
      </label>

      <div class="ec-popup-grid">
        <label class="ec-popup-field">
          <span>${esc(t.start)}</span>
          <input name="start" type="datetime-local" value="${toDatetimeLocalValue(context.event?.start || context.date)}" required />
        </label>

        <label class="ec-popup-field">
          <span>${esc(t.end)}</span>
          <input name="end" type="datetime-local" value="${toDatetimeLocalValue(context.event?.end || context.end || new Date((context.date || new Date()).getTime() + 60 * 60 * 1000))}" required />
        </label>
      </div>

      <label class="ec-popup-field">
        <span>${esc(t.resource)}</span>
        <select name="resourceId" ${isTimeline ? '' : 'disabled'}>
          ${resources.length
            ? resources.map(r => `<option value="${esc(r._id)}" ${r._id === String(selectedResourceId) ? 'selected' : ''}>${esc(r._label)}</option>`).join('')
            : `<option value="">${esc(t.noResource)}</option>`}
        </select>
      </label>

      <label class="ec-popup-field">
        <span>${esc(t.color)}</span>
        <input name="color" type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(context.event?.color || '') ? context.event.color : fallbackColor)}" />
      </label>

      <p class="ec-popup-error" hidden></p>

      <div class="ec-popup-actions">
        ${isEdit ? '<button type="button" class="ec-btn ec-btn-danger" data-ec-action="delete">' + esc(t.delete) + '</button>' : ''}
        <button type="button" class="ec-btn" data-ec-action="cancel">${esc(t.cancel)}</button>
        <button type="submit" class="ec-btn ec-btn-primary" data-ec-action="${isEdit ? 'update' : 'save'}">${esc(isEdit ? t.update : t.save)}</button>
      </div>
    </form>
  `;
}

function coerceRendererOutput(output) {
  if (output instanceof HTMLElement) return output;
  if (typeof output === 'string') {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = output;
    return wrapper;
  }
  return null;
}

export default function popupPlugin(calendar) {
  const overlay = ensurePopup();
  const popup = overlay.querySelector('.ec-popup');
  const body = overlay.querySelector('.ec-popup-body');
  let currentContext = null;

  function close() {
    overlay.classList.remove('open');
    body.innerHTML = '';
    currentContext = null;
  }

  function getFormPayload() {
    const title = body.querySelector('[name="title"]')?.value?.trim?.() || '';
    const startRaw = body.querySelector('[name="start"]')?.value;
    const endRaw = body.querySelector('[name="end"]')?.value;
    const resourceValue = body.querySelector('[name="resourceId"]')?.value || body.querySelector('[name="resource"]')?.value || '';
    const color = body.querySelector('[name="color"]')?.value || '#3b82f6';

    return {
      title,
      start: startRaw ? new Date(startRaw) : null,
      end: endRaw ? new Date(endRaw) : null,
      resourceId: resourceValue || currentContext?.resourceId || null,
      color,
    };
  }

  function setError(message = '') {
    const error = body.querySelector('.ec-popup-error');
    if (!error) return;
    error.hidden = !message;
    error.textContent = message;
  }

  function validatePayload(data) {
    if (!data.title) {
      setError(calendar.texts.form.titleRequired);
      return false;
    }
    if (!(data.start instanceof Date) || Number.isNaN(data.start.getTime())) {
      setError(calendar.texts.form.startInvalid);
      return false;
    }
    if (!(data.end instanceof Date) || Number.isNaN(data.end.getTime())) {
      setError(calendar.texts.form.endInvalid);
      return false;
    }
    if (!(data.start < data.end)) {
      setError(calendar.texts.form.endBeforeStart);
      return false;
    }
    setError('');
    return true;
  }

  function createContext(mode, partial) {
    const baseContext = {
      mode,
      event: partial.event,
      date: partial.date,
      end: partial.end,
      resourceId: partial.resourceId || null,
      close,
      save: (data) => {
        const payload = data || getFormPayload();
        if (!validatePayload(payload)) return;
        calendar.addEvent({
          ...payload,
          resourceId: calendar.mode === 'timeline' ? payload.resourceId : (payload.resourceId || null),
        });
        close();
      },
      update: (data) => {
        if (!baseContext.event) return;
        const payload = data || getFormPayload();
        if (!validatePayload(payload)) return;
        calendar._changeEvent(baseContext.event, {
          ...payload,
          resourceId: calendar.mode === 'timeline' ? payload.resourceId : (payload.resourceId || null),
        });
        close();
      },
      delete: () => {
        if (!baseContext.event) return;
        baseContext.event.remove();
        close();
      },
    };

    return baseContext;
  }

  function renderForm(context) {
    const resources = calendar.resourceModel.flat();
    body.innerHTML = '';

    if (typeof calendar.options.eventFormRenderer === 'function') {
      const customOutput = coerceRendererOutput(calendar.options.eventFormRenderer(context));
      if (customOutput) {
        body.appendChild(customOutput);
      } else {
        body.innerHTML = defaultFormMarkup(context, resources, calendar.mode === 'timeline', calendar.texts.form, '#3b82f6');
      }
    } else {
      body.innerHTML = defaultFormMarkup(context, resources, calendar.mode === 'timeline', calendar.texts.form, '#3b82f6');
    }

    const resourceInput = body.querySelector('[name="resourceId"], [name="resource"]');
    if (resourceInput && context.resourceId && !resourceInput.value) {
      resourceInput.value = context.resourceId;
    }

    overlay.classList.add('open');
  }

  function handleAction(action) {
    if (!currentContext) return;
    if (action === 'save') currentContext.save();
    if (action === 'update') currentContext.update();
    if (action === 'delete') currentContext.delete();
    if (action === 'cancel' || action === 'close') currentContext.close();
  }

  function open(date = new Date(), resourceId = '', end = null) {
    currentContext = createContext('create', {
      date: new Date(date),
      end,
      resourceId: resourceId || null,
    });
    renderForm(currentContext);
  }

  function openEvent(event) {
    currentContext = createContext('edit', {
      event,
      date: new Date(event.start),
      resourceId: event.resourceId || null,
    });
    renderForm(currentContext);
  }

  overlay.onclick = e => {
    if (e.target === overlay) {
      close();
      return;
    }

    const actionEl = e.target.closest('[data-ec-action]');
    if (!actionEl) return;
    handleAction(actionEl.dataset.ecAction);
  };

  popup.addEventListener('submit', e => {
    e.preventDefault();
    if (!currentContext) return;
    if (currentContext.mode === 'edit') currentContext.update();
    else currentContext.save();
  });

  calendar.popupApi = { open, openEvent, close };

  return {
    destroy() {
      calendar.popupApi = null;
      overlay.remove();
    },
  };
}

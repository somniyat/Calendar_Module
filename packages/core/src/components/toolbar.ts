// @ts-nocheck
import { h } from '../core/dom';
import { formatIso } from '../core/timeUtils';
import { canNavigate, canonicalView, resolveView, stepDate } from '../core/viewSpecs';

const ICONS = { prev: '‹', next: '›', prevYear: '«', nextYear: '»' };

function viewLabel(cal, name) {
  const { buttonText = {}, views = {} } = cal.options;
  const canonical = canonicalView(name);
  const spec = resolveView(name, cal.options);
  const own = views[name]?.buttonText ?? views[canonical]?.buttonText ?? buttonText[name] ?? buttonText[canonical];
  if (own) return own;
  const key = spec?.type === 'list' ? 'list' : spec?.single ? spec.unit : null;
  if (!key) return name;
  return buttonText[key] ?? cal.texts[key];
}

function button(cal, name, { label, hint, icon, pressed, disabled, data = {}, onclick }) {
  const bootstrap = String(cal.options.themeSystem).startsWith('bootstrap');
  return h('button', {
    type: 'button',
    class: [data.view ? 'ec-view-btn' : 'ec-nav-btn', `ec-${name}-button`, pressed && 'active', bootstrap && 'btn btn-primary ec-btn-themed'],
    title: hint,
    'aria-label': icon ? hint || name : null,
    'aria-pressed': pressed == null ? null : String(pressed),
    disabled,
    data,
    onclick,
  }, icon || label);
}

function item(cal, name, titleId) {
  const { texts } = cal;
  const { buttonText = {}, buttonHints = {}, customButtons = {}, buttonIcons = {} } = cal.options;
  const hintOf = fallback => {
    const hint = buttonHints[name];
    return typeof hint === 'function' ? hint(buttonText[name] ?? name) : hint ?? fallback;
  };

  if (name === 'title') return h('h2', { class: 'ec-header-title', id: titleId, 'aria-live': 'polite' }, cal.view.title);

  const custom = customButtons[name];
  if (custom) {
    const hint = typeof custom.hint === 'function' ? custom.hint(custom.text) : custom.hint;
    const el = button(cal, name, {
      label: custom.text, icon: custom.icon, hint, data: { action: name },
      onclick: ev => custom.click?.call(ev.currentTarget, ev, ev.currentTarget),
    });
    if (custom.didMount) cal._afterMount.push(() => custom.didMount(el));
    return el;
  }

  if (name in ICONS) {
    const direction = name.startsWith('prev') ? -1 : 1;
    const target = name.endsWith('Year') ? cal._yearStep(direction) : stepDate(cal.spec, cal.currentDate, direction, cal.viewOptions);
    const own = buttonText[name];
    return button(cal, name, {
      label: own,
      icon: own ? null : buttonIcons[name] || ICONS[name],
      hint: hintOf(texts[name]),
      data: { action: name },
      disabled: !canNavigate(cal, target),
      onclick: () => cal[name](),
    });
  }

  if (name === 'today') {
    return button(cal, name, {
      label: buttonText.today ?? texts.today, hint: hintOf(null), data: { action: 'today' },
      disabled: !canNavigate(cal, cal.now()), onclick: () => cal.today(),
    });
  }

  if (name === 'datePicker') {
    const input = h('input', { class: 'ec-date-picker-input', type: 'date', tabindex: '-1', 'aria-label': texts.goToDate, data: { action: 'date-picker-input' } });
    input.onchange = () => {
      input.classList.remove('open');
      if (input.value) cal.gotoDate(input.value, 'date-picker');
    };
    input.onblur = () => input.classList.remove('open');
    const trigger = button(cal, name, {
      icon: '📅', hint: hintOf(texts.goToDate), data: { action: 'toggle-date-picker' },
      onclick: () => {
        input.value = formatIso(cal.currentDate, { omitTime: true });
        input.classList.add('open');
        try { input.showPicker(); } catch { input.focus(); }
      },
    });
    return h('span', { class: 'ec-date-picker' }, trigger, input);
  }

  if (name === 'add') {
    if (!cal.popupApi) return null;
    return button(cal, name, { icon: '+', hint: hintOf(texts.add), data: { action: 'open-popup' }, onclick: () => cal.popupApi.open() });
  }

  const spec = resolveView(name, cal.options);
  if (!spec) {
    console.warn(`[OmniCalendar] unknown toolbar item: ${name}`);
    return null;
  }
  const label = viewLabel(cal, name);
  return button(cal, name, {
    label, hint: hintOf(texts.viewHint.replace('$0', label)), data: { view: name },
    pressed: cal.spec.canonical === spec.canonical, onclick: () => cal.changeView(name),
  });
}

/** `layout` is { left, center, right } or { start, center, end }: items separated by spaces, glued by commas. */
export function renderToolbar(cal, layout, kind) {
  if (!layout) return null;
  const titleId = kind === 'footer' ? null : `ec-title-${cal.uid}`;
  const section = (side, value) => h('div', { class: `ec-header-${side}` }, String(value || '').split(' ').filter(Boolean).map(group => {
    const items = group.split(',').map(name => item(cal, name.trim(), titleId)).filter(Boolean);
    return items.length > 1 ? h('div', { class: 'ec-button-group', role: 'group' }, items) : items;
  }));
  // left / right are physical sides; start / end follow the text direction.
  const rtl = cal.options.direction === 'rtl';
  const start = layout.start ?? (rtl ? layout.right : layout.left);
  const end = layout.end ?? (rtl ? layout.left : layout.right);
  return h('div', { class: kind === 'footer' ? 'ec-header ec-footer' : 'ec-header' }, section('left', start), section('center', layout.center), section('right', end));
}

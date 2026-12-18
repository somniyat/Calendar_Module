// @ts-nocheck
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value == null || value === false) return;
    if (key === 'class') el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
    else if (key === 'style') Object.entries(value).forEach(([k, v]) => { if (v != null) k.startsWith('--') ? el.style.setProperty(k, v) : (el.style[k] = v); });
    else if (key === 'data') Object.entries(value).forEach(([k, v]) => { if (v != null) el.dataset[k] = v; });
    else if (key.startsWith('on') && typeof value === 'function') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  });
  children.flat(Infinity).forEach(child => {
    if (child == null || child === false) return;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  });
  return el;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Fills `el` with what a *Content hook returned. Strings are text: only { html } is parsed as HTML.
 * Returns false when the hook gave nothing, so the caller renders its default content.
 */
export function setContent(el, content) {
  if (content === undefined || content === true) return false;
  if (content === null || content === false) return true;
  if (content instanceof Node) el.append(content);
  else if (Array.isArray(content)) content.forEach(item => setContent(el, item));
  else if (typeof content === 'object' && 'html' in content) el.innerHTML = content.html;
  else if (typeof content === 'object' && content.domNodes) el.append(...Array.from(content.domNodes));
  else el.append(document.createTextNode(String(content)));
  return true;
}

export function classList(value) {
  if (!value) return [];
  return (Array.isArray(value) ? value : String(value).split(/\s+/)).filter(Boolean);
}

/** Runs the <name>ClassNames / Content / DidMount / WillUnmount hooks of an option family. */
export function applyHooks(cal, name, info, el, target, renderDefault) {
  const options = cal.viewOptions;
  const classes = options[`${name}ClassNames`];
  el.classList.add(...classList(typeof classes === 'function' ? classes(info) : classes));
  const content = options[`${name}Content`];
  const custom = typeof content === 'function' ? content(info, h) : content;
  if (!setContent(target, custom)) renderDefault?.(target);
  const { [`${name}DidMount`]: didMount, [`${name}WillUnmount`]: willUnmount } = options;
  if (didMount) cal._afterMount.push(() => didMount({ ...info, el }));
  if (willUnmount) cal._beforeUnmount.push(() => willUnmount({ ...info, el }));
}

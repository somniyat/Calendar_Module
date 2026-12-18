// @ts-nocheck
import { formatIso } from './timeUtils';

let sourceCounter = 0;

/** An event source is an array, a function, a JSON feed URL, or an object wrapping one of them in `events` / `url`. */
export function createSource(input, calendar) {
  const object = input && typeof input === 'object' && !Array.isArray(input) ? input : null;
  const content = object ? object.events ?? object.url : input;
  if (content == null) return null;
  const source = {
    uid: ++sourceCounter,
    input,
    meta: object || {},
    content,
    kind: typeof content === 'function' ? 'function' : typeof content === 'string' ? 'json' : 'array',
    fetched: null,
    request: 0,
    key: object ? object.id ?? content : content,
  };
  source.api = {
    id: object?.id != null ? String(object.id) : '',
    url: source.kind === 'json' ? content : '',
    refetch: () => calendar._fetch([source], true),
    remove: () => calendar._removeSource(source),
  };
  return source;
}

async function fetchJson(source, range, options) {
  const { meta } = source;
  const extra = typeof meta.extraParams === 'function' ? meta.extraParams() : meta.extraParams;
  const params = new URLSearchParams({
    [meta.startParam ?? options.startParam]: range.startStr,
    [meta.endParam ?? options.endParam]: range.endStr,
    ...(extra || {}),
  });
  const method = (meta.method || 'GET').toUpperCase();
  const get = method === 'GET';
  const url = get ? `${source.content}${source.content.includes('?') ? '&' : '?'}${params}` : source.content;
  const response = await fetch(url, { method, credentials: 'same-origin', ...(get ? {} : { body: params }) });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { response });
  return response.json();
}

/** Calls the source once for a range. `done(error, events)` is called at most once. */
export function runSource(source, range, options, done) {
  let finished = false;
  const finish = (error, events) => {
    if (finished) return;
    finished = true;
    done(error, events);
  };
  const success = events => finish(null, events);
  const failure = error => finish(error instanceof Error ? error : Object.assign(new Error(error?.message || 'Event source failed'), { detail: error }));
  try {
    const info = { start: range.start, end: range.end, startStr: formatIso(range.start), endStr: formatIso(range.end), timeZone: 'local' };
    const result = source.kind === 'json' ? fetchJson(source, info, options) : source.content.call(null, info, success, failure);
    if (result && typeof result.then === 'function') result.then(success, failure);
  } catch (error) {
    failure(error);
  }
}

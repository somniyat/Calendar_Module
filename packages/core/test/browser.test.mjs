// Drives the built library in a real Chrome (default install, or CHROME_PATH).
//   pnpm --filter @somniyat/omnicalendar build && pnpm --filter @somniyat/omnicalendar test
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const chrome = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => fs.existsSync(p));

let browser;
let page;
let errors;

before(async () => { browser = await puppeteer.launch({ executablePath: chrome, headless: true }); });
after(() => browser?.close());

beforeEach(async () => {
  await page?.close();
  errors = [];
  page = await browser.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.emulateTimezone('Europe/Zurich');
  await page.setViewport({ width: 1200, height: 900 });
  await page.setContent('<!doctype html><html><body style="margin:0"><div id="cal" class="host"></div></body></html>');
  await page.addStyleTag({ path: path.join(dist, 'omnicalendar.css') });
  await page.addScriptTag({ path: path.join(dist, 'omnicalendar.global.js') });
  await page.evaluate(() => { window.log = []; });
});

/** Creates the calendar in the page. `options` is source text, so that it can hold functions. */
const make = options => page.evaluate(`window.cal = new OmniCalendar('#cal', Object.assign({ locale: 'fr', plugins: ['interaction'], initialDate: '2026-12-16', now: '2026-12-16T10:15:00' }, ${options})); undefined`);
const texts = selector => page.$$eval(selector, els => els.filter(e => !e.hidden).map(e => e.textContent));
const count = selector => page.$$eval(selector, els => els.filter(e => !e.hidden).length);
const log = () => page.evaluate(() => JSON.parse(JSON.stringify(window.log)));
const title = () => page.$eval('.ec-header-title', e => e.textContent);
const center = selector => page.$eval(selector, el => {
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
const local = (id, key = 'start') => page.evaluate((i, k) => cal.formatIso(cal.getEventById(i)[k]).slice(0, 16), id, key);
const noErrors = () => assert.deepEqual(errors, []);
const column = id => page.$eval(`[data-event-id="${id}"]`, e => e.style.gridColumn);

async function drag(from, to, { release = true } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y + 2, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  if (release) await page.mouse.up();
}
const cell = date => center(`.ec-month-cell[data-date="${date}"]`);
/** A point in the time grid: column index and time of day. */
const at = (col, hours) => page.evaluate((c, h) => {
  const grid = document.querySelector('.ec-timegrid-columns');
  const scroller = document.querySelector('.ec-standard-body');
  const top = (grid.offsetHeight * h) / 24;
  scroller.scrollTop = Math.max(0, grid.offsetHeight * (7 / 24));
  const r = document.querySelectorAll('.ec-timegrid-col')[c].getBoundingClientRect();
  return { x: r.x + r.width / 2, y: grid.getBoundingClientRect().y + top + 3 };
}, col, hours);

test('month: timed events on their day, across midnight, French texts', async () => {
  await make(`{ events: [
    { id: 'A', title: 'Matin', start: '2026-12-16T08:00:00', end: '2026-12-16T10:00:00' },
    { id: 'C', title: 'Nuit', start: '2026-12-18T20:00:00', end: '2026-12-19T09:00:00' },
    { id: 'D', title: 'Minuit', start: '2026-12-21T20:00:00', end: '2026-12-22T00:00:00' }] }`);
  assert.deepEqual([await column('A'), await column('C'), await column('D')], ['3 / 4', '5 / 7', '1 / 2']);
  assert.equal(await title(), 'décembre 2026');
  assert.deepEqual(await texts('.ec-header-left button'), ['‹', '›', "Aujourd'hui", '📅']);
  assert.deepEqual(await texts('.ec-header-right button'), ['Mois', 'Semaine', 'Jour']);
  assert.ok(await page.$eval('#cal', e => e.classList.contains('host')), 'keeps the classes of the host');
  noErrors();
});

test('titles are text; HTML only through { html }', async () => {
  await make(`{ initialView: 'timeGridWeek', events: [{ id: 'X', title: '<img src=x onerror="window.hacked=1">', start: '2026-12-16T08:00:00' }] }`);
  assert.equal(await count('[data-event-id="X"] img'), 0);
  assert.match((await texts('[data-event-id="X"] .ec-event-title'))[0], /^<img/);
  await page.evaluate(() => cal.setOptions({ eventContent: ({ event }) => ({ html: '<b class="own">' + event.id + '</b>' }) }));
  assert.deepEqual(await texts('.own'), ['X']);
  noErrors();
});

test('+n more opens a popover with every event of the day', async () => {
  const events = Array.from({ length: 6 }, (_, i) => `{ id: 'm${i}', title: 'RDV ${i}', start: '2026-12-16T0${i + 1}:00:00' }`).join(',');
  await make(`{ dayMaxEvents: 2, eventClick: i => log.push(i.event.id), events: [${events}] }`);
  assert.deepEqual(await texts('.ec-more'), ['+4 en plus']);
  await page.click('.ec-more');
  assert.equal(await count('.ec-popover .ec-event'), 6);
  await page.click('.ec-popover [data-event-id="m5"]');
  assert.deepEqual(await log(), ['m5']);
  await page.keyboard.press('Escape');
  assert.equal(await count('.ec-popover'), 0);
  noErrors();
});

test('v4 option names: header, eventLimit, eventLimitText, defaultView', async () => {
  const events = Array.from({ length: 6 }, (_, i) => `{ id: 'm${i}', title: 'RDV ${i}', start: '2026-12-16T0${i + 1}:00:00' }`).join(',');
  await make(`{ defaultView: 'dayGridMonth', header: { left: 'title', right: 'prev,next' }, eventLimit: 3, eventLimitText: 'Plus', events: [${events}] }`);
  assert.deepEqual(await texts('.ec-more'), ['+4 Plus'], 'eventLimit: n means n lines, the link included');
  assert.deepEqual(await texts('.ec-header-right button'), ['‹', '›']);
  noErrors();
});

test('dayMaxEvents: true fits the height, whatever the height of the content', async () => {
  const events = Array.from({ length: 8 }, (_, i) => `{ title: 'RDV ${i}', start: '2026-12-16T0${i + 1}:00:00' }`).join(',');
  await make(`{ eventLimit: true, height: 800, fixedWeekCount: true, events: [${events}], eventContent: i => ({ html: '<div style="height:30px">' + i.event.title + '</div>' }) }`);
  assert.equal(await page.$eval('#cal', e => e.offsetHeight), 800);
  assert.equal(await count('.ec-week'), 6);
  const overflow = await page.$$eval('.ec-week', weeks => weeks.filter(w => {
    const { bottom } = w.getBoundingClientRect();
    return [...w.querySelectorAll('.ec-event, .ec-more')].some(e => !e.hidden && e.getBoundingClientRect().bottom > bottom + 1);
  }).length);
  assert.equal(overflow, 0);
  const shown = await count('.ec-event');
  assert.ok(shown >= 1 && shown < 8, `shown: ${shown}`);
  assert.deepEqual(await texts('.ec-more'), [`+${8 - shown} en plus`]);
  noErrors();
});

test('function source: range, refetch, empty answer, stale answer, loading', async () => {
  await make(`{ hiddenDays: [0], loading: on => log.push(on), events(info, success) {
    (window.calls ||= []).push([info.startStr.slice(0, 10), info.endStr.slice(0, 10)]);
    (window.answers ||= []).push(success);
  } }`);
  assert.deepEqual(await page.evaluate(() => calls), [['2026-11-30', '2027-01-04']]);
  await page.evaluate(() => answers[0]([{ id: 1, title: 'Un', start: '2026-12-16T08:00:00' }]));
  assert.equal(await count('.ec-event'), 1);
  assert.equal(await count('.ec-week:first-child .ec-month-cell'), 6, 'Sunday hidden');
  await page.click('[data-view="week"]');
  assert.equal(await page.evaluate(() => calls.length), 1, 'the month already covers the week');
  await page.click('[data-view="month"]');
  await page.evaluate(() => { cal.refetchEvents(); cal.refetchEvents(); });
  await page.evaluate(() => { answers[2]([]); answers[1]([{ title: 'Périmé', start: '2026-12-17' }]); });
  assert.equal(await count('.ec-event'), 0);
  await page.click('[data-action="next"]');
  assert.equal((await page.evaluate(() => calls.at(-1)))[0], '2026-12-28');
  assert.equal(await title(), 'janvier 2027');
  assert.deepEqual(await log(), [true, false, true, false, true]);
  noErrors();
});

test('promise and failing sources, source colors, JSON feed, removal', async () => {
  await make(`{ eventSourceFailure: e => log.push(e.message), eventSources: [
    { id: 's1', color: '#123456', events: async () => [{ id: 'p', title: 'P', start: '2026-12-16' }] },
    { events: () => Promise.reject(new Error('panne')) }] }`);
  await page.waitForSelector('[data-event-id="p"]');
  assert.equal(await page.$eval('[data-event-id="p"]', e => e.style.background), 'rgb(18, 52, 86)');
  assert.deepEqual(await log(), ['panne']);
  await page.evaluate(() => {
    window.fetch = async url => {
      log.push(String(url));
      return { ok: true, json: async () => [{ id: 'j', title: 'J', start: '2026-12-17' }] };
    };
    cal.addEventSource({ url: '/feed', extraParams: { mag: 4 } });
  });
  await page.waitForSelector('[data-event-id="j"]');
  assert.match((await log()).at(-1), /^\/feed\?start=2026-11-30.*mag=4$/);
  await page.evaluate(() => cal.getEventSourceById('s1').remove());
  assert.equal(await count('[data-event-id="p"]'), 0);
  noErrors();
});

test('week: position, overlap, events without length, slot range, now indicator', async () => {
  await make(`{ initialView: 'timeGridWeek', hiddenDays: [0], nowIndicator: true, slotMinTime: '06:00:00', slotMaxTime: '20:00:00', slotEventOverlap: false, events: [
    { id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T10:00:00' },
    { id: 'b', title: 'B', start: '2026-12-16T09:00:00', end: '2026-12-16T11:00:00' },
    { id: 'z', title: 'Sans durée', start: '2026-12-17T08:00:00', end: '2026-12-17T08:00:00' },
    { id: 'j', title: 'Jour', start: '2026-12-15', end: '2026-12-17' }] }`);
  assert.equal(await count('.ec-timegrid-col'), 6);
  assert.match(await title(), /14.*19/, 'the hidden Sunday is not named');
  const box = id => page.$eval(`.ec-timegrid-slots [data-event-id="${id}"]`, e => {
    const r = e.getBoundingClientRect();
    return { left: r.x, right: r.right, height: r.height };
  });
  const [a, b, z] = [await box('a'), await box('b'), await box('z')];
  assert.ok(a.right <= b.left + 1, 'side by side');
  assert.ok(Math.abs(a.height - 96) < 2, `2 h = 4 slots of 24 px, got ${a.height}`);
  assert.ok(Math.abs(z.height - 48) < 2, `an end equal to the start means 1 h, got ${z.height}`);
  assert.equal(await page.$eval('.ec-allday-row [data-event-id="j"]', e => e.style.gridColumn), '2 / 4');
  assert.equal(await count('.ec-now-line-h'), 1);
  assert.equal(await count('.ec-timegrid-lane'), 28);
  await page.click('[data-action="next"]');
  assert.equal(await page.evaluate(() => cal.formatIso(cal.view.activeStart, true)), '2026-12-21', 'next = one week');
  noErrors();
});

test('drag in the month keeps the time; delta, revert, Escape, no stray click', async () => {
  await make(`{ events: [{ id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T10:00:00' }], eventClick: () => log.push('click'),
    eventDrop: i => { log.push([i.delta.days, i.oldEvent.startStr.slice(0, 16)]); window.revert = i.revert; } }`);
  await drag(await center('[data-event-id="a"]'), await cell('2026-12-24'));
  assert.deepEqual([await local('a'), await local('a', 'end')], ['2026-12-24T08:00', '2026-12-24T10:00']);
  assert.deepEqual(await log(), [[8, '2026-12-16T08:00']]);
  await page.evaluate(() => revert());
  assert.equal(await local('a'), '2026-12-16T08:00');
  await drag(await center('[data-event-id="a"]'), await cell('2026-12-10'), { release: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await local('a'), '2026-12-16T08:00', 'Escape cancels');
  noErrors();
});

test('drag and resize in the week, to and from the all-day row', async () => {
  await make(`{ initialView: 'timeGridWeek', eventResize: i => log.push(i.endDelta.milliseconds / 60000), events: [
    { id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T09:00:00' }] }`);
  await drag(await at(2, 8), await at(3, 10.5));
  assert.equal(await local('a'), '2026-12-17T10:30');
  const box = await page.$eval('[data-event-id="a"]', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, bottom: r.bottom }; });
  await drag({ x: box.x, y: box.bottom - 3 }, { x: box.x, y: box.bottom + 45 });
  assert.equal(await local('a', 'end'), '2026-12-17T12:30');
  assert.deepEqual(await log(), [60]);
  await drag(await at(3, 11), await center('.ec-allday-row .ec-month-cell:nth-child(1)'));
  assert.equal(await page.evaluate(() => cal.getEventById('a').allDay), true);
  assert.equal(await local('a'), '2026-12-14T00:00');
  const target = await at(4, 9);
  await drag(await center('[data-event-id="a"]'), target);
  assert.deepEqual([await local('a'), await local('a', 'end')], ['2026-12-18T09:00', '2026-12-18T10:00']);
  noErrors();
});

test('all-day resize in the month', async () => {
  await make(`{ events: [{ id: 'a', title: 'A', start: '2026-12-15', end: '2026-12-16' }] }`);
  const edge = await page.$eval('[data-event-id="a"]', e => { const r = e.getBoundingClientRect(); return { x: r.right - 3, y: r.y + r.height / 2 }; });
  await drag(edge, await cell('2026-12-17'));
  assert.equal(await local('a', 'end'), '2026-12-18T00:00');
  assert.equal(await column('a'), '2 / 5');
  noErrors();
});

test('editable: false, overlap, constraint and validRange block changes', async () => {
  await make(`{ editable: false, dragRevertDuration: 0, events: [{ id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T09:00:00' }] }`);
  const tryTo = async date => { await drag(await center('[data-event-id="a"]'), await cell(date)); return local('a'); };
  assert.equal(await tryTo('2026-12-24'), '2026-12-16T08:00', 'editable: false');
  await page.evaluate(() => {
    cal.setOptions({ editable: true, eventOverlap: false });
    cal.addEvent({ id: 'b', title: 'B', start: '2026-12-24T08:30:00', end: '2026-12-24T10:00:00' });
  });
  assert.equal(await tryTo('2026-12-24'), '2026-12-16T08:00', 'overlap');
  await page.evaluate(() => cal.setOptions({ eventOverlap: true, eventConstraint: 'businessHours', businessHours: { daysOfWeek: [1, 2, 3], startTime: '07:00', endTime: '18:00' } }));
  assert.equal(await tryTo('2026-12-24'), '2026-12-16T08:00', 'Thursday is outside the constraint');
  assert.equal(await tryTo('2026-12-22'), '2026-12-22T08:00');
  await page.evaluate(() => cal.setOptions({ eventConstraint: null, businessHours: null, validRange: { start: '2026-12-10', end: '2026-12-25' } }));
  assert.equal(await page.$eval('[data-action="next"]', b => b.disabled), true);
  assert.equal(await tryTo('2026-12-28'), '2026-12-22T08:00', 'validRange');
  noErrors();
});

test('dateClick, select and unselect', async () => {
  await make(`{ selectable: true, dateClick: i => log.push(['click', i.dateStr, i.allDay]), select: i => log.push(['select', i.startStr, i.endStr]), unselect: () => log.push(['unselect']) }`);
  const day = await cell('2026-12-09');
  await page.mouse.click(day.x, day.y);
  await drag(await cell('2026-12-15'), await cell('2026-12-18'));
  assert.deepEqual(await log(), [['click', '2026-12-09', true], ['select', '2026-12-09', '2026-12-10'], ['unselect'], ['select', '2026-12-15', '2026-12-19']]);
  assert.equal(await count('.ec-highlight-select'), 1);
  await page.evaluate(() => { log.length = 0; cal.changeView('timeGridWeek'); });
  const slot = await at(2, 9.5);
  await page.mouse.click(slot.x, slot.y);
  assert.deepEqual((await log()).find(l => l[0] === 'click'), ['click', '2026-12-16T09:30:00+01:00', false]);
  noErrors();
});

test('clicks: duplicate ids, url, keyboard, hover', async () => {
  await make(`{ eventClick: i => { log.push(i.event.title); i.jsEvent.preventDefault(); }, eventMouseEnter: i => log.push('in ' + i.event.title), events: [
    { id: 7, title: 'un', start: '2026-12-16T08:00:00' }, { id: 7, title: 'deux', start: '2026-12-17T08:00:00' }, { id: 'u', title: 'lien', url: 'https://example.com/', start: '2026-12-18' }] }`);
  const byTitle = text => page.evaluateHandle(t => [...document.querySelectorAll('.ec-event')].find(e => e.textContent.includes(t)), text);
  await (await byTitle('deux')).click();
  await (await byTitle('lien')).click();
  await (await byTitle('un')).focus();
  await page.keyboard.press('Enter');
  const entries = await log();
  assert.deepEqual(entries.filter(x => !x.startsWith('in')), ['deux', 'lien', 'un']);
  assert.ok(entries.includes('in deux'));
  assert.equal(page.url(), 'about:blank');
  noErrors();
});

test('every view renders; custom views, toolbar, footer, changeView with a date', async () => {
  await make(`{ headerToolbar: { left: 'prevYear,prev,next,nextYear today perso', center: 'title', right: 'dayGridMonth,dayGridWeek,timeGridFourDay,listMonth,multiMonthYear' },
    footerToolbar: { center: 'title' }, customButtons: { perso: { text: 'Exporter', click: () => log.push('export') } },
    views: { timeGridFourDay: { type: 'timeGrid', duration: { days: 4 }, buttonText: '4 jours' }, dayGrid3w: { type: 'dayGrid', duration: { weeks: 3 } } },
    weekNumbers: true, viewDidMount: i => log.push(i.view.type),
    events: [{ id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T09:30:00' }, { id: 'n', title: 'N', start: '2026-12-29', end: '2027-01-02' }] }`);
  assert.deepEqual(await texts('.ec-header:not(.ec-footer) .ec-header-right button'), ['Mois', 'Semaine', '4 jours', 'Planning', 'Année']);
  await page.click('.ec-perso-button');
  assert.equal((await texts('.ec-week-number'))[0], 'S49');
  const seen = {};
  for (const view of ['dayGridWeek', 'dayGridDay', 'timeGridFourDay', 'timeGridDay', 'listMonth', 'listWeek', 'multiMonthYear', 'dayGrid3w', 'dayGridYear', 'resourceTimelineWeek', 'dayGridMonth']) {
    await page.evaluate(v => cal.changeView(v), view);
    seen[view] = [await title(), await count('.ec-event')];
  }
  assert.match(seen.timeGridFourDay[0], /^16.19 déc\. 2026$/);
  assert.equal(seen.timeGridDay[0], '16 décembre 2026');
  assert.deepEqual(seen.listMonth, ['décembre 2026', 4]);
  assert.equal(seen.multiMonthYear[0], '2026');
  assert.equal(seen.dayGridDay[1], 1);
  assert.deepEqual(seen.dayGridMonth, ['décembre 2026', 2]);
  assert.ok((await log()).includes('export') && (await log()).includes('listMonth'));
  await page.evaluate(() => cal.changeView('timeGridDay', '2026-12-25'));
  assert.equal(await title(), '25 décembre 2026');
  await page.click('[data-action="nextYear"]');
  assert.equal(await title(), '25 décembre 2027');
  noErrors();
});

test('list: times and empty message in French', async () => {
  await make(`{ initialView: 'listWeek', events: [{ id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T09:30:00' }, { id: 'b', title: 'B', start: '2026-12-16' }] }`);
  assert.deepEqual(await texts('.ec-list-event .ec-event-time'), ['Toute la journée', '8:00 – 9:30']);
  await page.click('[data-action="next"]');
  assert.deepEqual(await texts('.ec-list-empty'), ['Aucun évènement à afficher']);
  noErrors();
});

test('navLinks open the day view of the toolbar', async () => {
  await make(`{ navLinks: true, headerToolbar: { center: 'title', right: 'dayGridMonth,timeGridDay' } }`);
  await page.evaluate(() => [...document.querySelectorAll('.ec-day-number')].find(e => e.textContent === '24').click());
  assert.equal(await page.evaluate(() => cal.view.type), 'timeGridDay');
  assert.equal(await title(), '24 décembre 2026');
  noErrors();
});

test('recurring events, groups, background events', async () => {
  await make(`{ events: [
    { id: 'r', title: 'R', daysOfWeek: [1], startTime: '09:00', endTime: '10:00', startRecur: '2026-12-07', endRecur: '2026-12-22' },
    { id: 'g1', groupId: 'g', title: 'G1', start: '2026-12-09' }, { id: 'g2', groupId: 'g', title: 'G2', start: '2026-12-10' },
    { id: 'bg', start: '2026-12-24', end: '2026-12-26', display: 'background' }] }`);
  assert.equal(await count('[data-event-id="r"]'), 3);
  assert.equal(await count('.ec-bg-event'), 1);
  await drag(await center('[data-event-id="g1"]'), await cell('2026-12-16'));
  assert.deepEqual([await local('g1'), await local('g2')], ['2026-12-16T00:00', '2026-12-17T00:00']);
  await drag(await center('[data-event-id="r"]'), await cell('2026-12-08'));
  assert.deepEqual(await page.$$eval('[data-event-id="r"]', els => els.map(e => e.style.gridColumn)), ['2 / 3', '2 / 3', '2 / 3']);
  noErrors();
});

test('hooks: classNames, didMount, willUnmount, dayCell, eventRender (v4)', async () => {
  await make(`{ events: [{ id: 'a', title: 'A', start: '2026-12-16', className: 'x y', extendedProps: { bl: 5 }, ville: 'Nyon' }, { id: 'b', title: 'B', start: '2026-12-17' }],
    eventClassNames: i => ['bl-' + i.event.extendedProps.bl], eventDidMount: i => log.push('+' + i.event.id + i.el.isConnected), eventWillUnmount: i => log.push('-' + i.event.id),
    dayCellClassNames: i => i.isToday ? ['auj'] : [], eventRender: i => i.event.id === 'b' ? false : undefined }`);
  assert.ok(await page.$('[data-event-id="a"].x.y.bl-5'));
  assert.equal(await page.evaluate(() => cal.getEventById('a').extendedProps.ville), 'Nyon');
  assert.equal(await count('[data-event-id="b"]'), 0);
  assert.equal(await count('.ec-month-cell.auj'), 1);
  await page.evaluate(() => cal.destroy());
  assert.deepEqual((await log()).filter(x => x.includes('a')), ['+atrue', '-a']);
  assert.equal(await page.$eval('#cal', e => e.className + e.innerHTML), 'host');
  noErrors();
});

test('event API and onEventsChange', async () => {
  await make(`{ events: [{ id: 'a', title: 'A', start: '2026-12-16T08:00:00', end: '2026-12-16T09:00:00' }], onEventsChange: (all, i) => log.push(i.action + all.length) }`);
  const kept = await page.evaluate(() => {
    const e = cal.getEventById('a');
    e.setProp('title', 'Neuf');
    e.moveDates({ days: 1, hours: 2 });
    e.setExtendedProp('k', 1);
    cal.addEvent({ id: 'b', title: 'B', start: '2026-12-18' });
    cal.getEventById('b').remove();
    return e.title + e.extendedProps.k;
  });
  assert.equal(kept, 'Neuf1');
  assert.deepEqual([await local('a'), await local('a', 'end')], ['2026-12-17T10:00', '2026-12-17T11:00']);
  assert.deepEqual(await log(), ['update1', 'update1', 'update1', 'add2', 'remove1']);
  noErrors();
});

test('external dragging', async () => {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('afterbegin', '<div id="box"><span class="it" data-event=\'{"title":"Ext","duration":"02:00","startTime":"14:00"}\'>Ext</span></div>');
    window.draggable = new OmniCalendar.Draggable('#box', { itemSelector: '.it' });
  });
  await make(`{ droppable: true, drop: i => log.push(i.dateStr.slice(0, 16)), eventReceive: i => log.push(i.event.title) }`);
  await drag(await center('.it'), await cell('2026-12-11'));
  assert.deepEqual(await log(), ['2026-12-11T14:00', 'Ext']);
  assert.equal(await count('.ec-event'), 1);
  noErrors();
});

test('popup plugin creates and edits, in French, with a numeric id', async () => {
  await make(`{ plugins: ['interaction', 'popup'], events: [{ id: 5, title: 'Avant', start: '2026-12-16T08:00:00', end: '2026-12-16T09:00:00' }] }`);
  await page.click('[data-event-id="5"]');
  assert.equal(await page.$eval('.ec-popup-title', e => e.textContent), "Modifier l'évènement");
  await page.$eval('.ec-popup [name="title"]', e => { e.value = 'Après'; });
  await page.click('.ec-popup [type="submit"]');
  assert.deepEqual(await texts('[data-event-id="5"] .ec-event-title'), ['Après']);
  const day = await cell('2026-12-09');
  await page.mouse.click(day.x, day.y);
  assert.equal(await page.$eval('.ec-popup [name="start"]', e => e.value), '2026-12-09T00:00');
  noErrors();
});

test('resource timeline: numeric ids, exact axis, escaping', async () => {
  await make(`{ mode: 'timeline', initialView: 'resourceTimelineMonth', resources: [{ id: 1, title: 'R1' }, { id: 2, title: 'R2' }], eventClick: i => log.push([i.event.id, i.resource.title]),
    events: [{ id: 9, resourceId: 2, title: '<b>x</b>', start: '2026-12-02', end: '2026-12-04' }] }`);
  assert.equal(await count('.ec-time-slot'), 31);
  assert.equal(await page.$eval('.ec-events-layer .ec-event', e => Math.round(parseFloat(e.style.left))), 72);
  await page.click('.ec-events-layer .ec-event');
  assert.deepEqual(await log(), [[9, 'R2']]);
  await page.evaluate(() => cal.changeView('dayGridMonth'));
  assert.equal(await count('.ec-day-front .ec-event'), 1);
  noErrors();
});

test('scroll kept on a data refresh, month-end navigation, DST week', async () => {
  await make(`{ initialView: 'timeGridWeek', initialDate: '2026-10-25' }`);
  assert.equal(await count('.ec-timegrid-col'), 7);
  assert.ok(await page.$eval('.ec-standard-body', e => e.scrollTop) > 200, 'scrollTime 06:00');
  await page.evaluate(() => {
    document.querySelector('.ec-standard-body').scrollTop = 333;
    cal.addEvent({ id: 'd', title: 'D', start: '2026-10-25T09:00:00', end: '2026-10-25T10:00:00' });
  });
  assert.equal(await page.$eval('.ec-standard-body', e => e.scrollTop), 333);
  assert.equal(await page.$eval('[data-event-id="d"]', e => e.style.top), '37.5%');
  await page.evaluate(() => { cal.changeView('month'); cal.gotoDate('2027-01-31'); cal.next(); });
  assert.equal(await title(), 'février 2027');
  noErrors();
});

'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scripts = ['core', 'i18n-dict', 'i18n', 'views/mods', 'views/homework'].map(name =>
  new vm.Script(readFileSync(join(__dirname, '../assets/js/' + name + '.js'), 'utf8'), { filename: name + '.js' }));
const flush = () => new Promise(resolve => setTimeout(resolve, 5));
const plain = v => JSON.parse(JSON.stringify(v));
const OWN = 'pluginData.assessmentPlan', PENDING = 'homework.pending.a';

function app({ saved = [], homeworks = [{ ID: 'S1', Content: 'School', DateEnd: '2026-10-13', Subject: { Id: ' 1', Name: 'Math' } }], teacher = false, fail } = {}) {
  const timers = [], puts = [], toasts = [], boxes = {}, fields = {}, buttons = {}, texts = [];
  let load, list = 0, sheets = 0;
  const context = vm.createContext({ window: { addEventListener() {}, removeEventListener() {}, scrollTo() {} }, document: { addEventListener() {} }, console,
    navigator: { onLine: true }, setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; },
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-10-12T13:00:00'])); } static now() { return +new Date('2026-10-12T13:00:00'); } } });
  scripts[0].runInContext(context);
  const BK = context.window.BK;
  const node = (tag, props, ...kids) => ({ tag, ...props, kids, classList: { add() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, remove() {},
    closest: () => null, appendChild(c) { kids.push(c); }, replaceWith() {}, get firstChild() { return kids.flat().find(Boolean); }, get lastChild() { return null; },
    set textContent(_) { kids.length = 0; } });
  const words = n => n == null ? '' : typeof n === 'object' ? (n.kids || [n].flat()).flat().map(k => k === n ? '' : words(k)).join(' ') : String(n);
  BK.profile = { id: 'a' };
  BK.ui = {};
  BK.router.current = () => ({ state: {} });
  BK.settings[OWN + '.a'] = saved;
  BK.native.setSetting = async () => fail?.save ? { ok: false } : { ok: true };
  BK.native.haptic = async () => {};
  BK.uiStyle = { current: () => 'modern' };
  BK.sanitize = { toText: s => s };
  const input = o => { let value = o.value || ''; return fields[o.label] = { el: node('input'), type(v) { value = v; }, value: () => value, setError(e) { this.error = e; }, focus() {}, options: o.options }; };
  scripts.slice(1, 4).forEach(s => s.runInContext(context));
  BK.lang = 'en';
  const routes = {};
  BK.route = (path, o) => { routes[path] = o; };
  BK.util.h = node;
  Object.assign(BK.ui, { toast: s => toasts.push(s), tabs: () => ({ el: node('tabs'), set() {} }), setTabs() {}, setActions(a) { BK.actions = a; }, icon: () => node('i'), text: s => s,
    errorText: () => 'failed', errorState: () => node('p', null, 'load failed'), field: input, select: input, dateField: input, segmented: o => input({ ...o, label: 'kind' }),
    checkbox(o) { const cb = { input: { checked: o.checked, setAttribute() {} }, el: node('label') }; cb.tick = v => { cb.input.checked = v; o.onChange(v); }; (boxes[o.label ? 'sheet' : 'list'] ||= []).push(cb); return cb; },
    button: o => { buttons[o.label] = o.onClick; return node('button'); }, dialog: async () => true,
    sheet: () => { sheets++; return { close() { this.closed = true; sheets--; } }; } });
  BK.user.set({ UserType: teacher ? 'teacher' : 'student', EnabledModules: [{ Module: 'Homeworks', Rights: ['ShowHomeworks'] }] });
  scripts[4].runInContext(context);
  let refreshed = 0;
  BK.refresh = () => { refreshed++; };
  BK.api.peek = async () => ({ data: { Subjects: [{ SubjectID: '1', SubjectName: 'Math' }, { SubjectID: '2 ', SubjectName: 'Art' }] } });
  BK.api.fetch = async () => { list++; if (fail?.list) throw { offline: true }; return { data: { Homeworks: homeworks } }; };
  BK.api.put = (path, body, opts) => new Promise((resolve, reject) => puts.push({ path, opts, resolve, reject }));
  BK.load = (spec, render, o) => { load = { render, o }; return { reload: async () => {} }; };
  const el = node('main');
  let leave;
  return { BK, puts, toasts, timers, fields, buttons, boxes, context, get listed() { return list; }, get sheets() { return sheets; }, get refreshed() { return refreshed; },
    get pending() { return plain(BK.setting(PENDING, {})); }, get stored() { return plain(BK.setting(OWN)); }, get text() { return words(el); }, el,
    open() { boxes.list = []; el.kids.length = 0; leave = routes['#/ukoly'].render(el, {}, {}); load.render({ Homeworks: plain(homeworks) }); },
    broken() { leave = routes['#/ukoly'].render(el, {}, {}); load.o.error({ offline: true }, false); }, leave() { leave(); } };
}

const own = (key, extra) => ({ key: 'own:' + key, kind: 'hw', title: 'Read ' + key, sid: '1', subject: 'Math', date: '2026-10-12', weight: null, done: false, ...extra });

test('ticking own homework never reaches the school and keeps every other planner record', async () => {
  const others = [{ key: 'hw:S1', weight: 2 }, { key: 'test:x', date: '2026-10-20' }, { key: 'own:old', title: 'Old', date: '2026-10-20', sid: '1' }];
  const a = app({ saved: [...others, own('1')] });
  a.BK.setSetting('homework.toggleDenied', { a: true });
  a.open();
  assert.match(a.text, /Read 1/);
  assert.match(a.text, /Mine/);
  assert.doesNotMatch(a.text, /Old/);
  assert.equal(a.boxes.list.length, 1, 'only own homework stays tickable when the school denies ticks');
  a.boxes.list[0].tick(true);
  await flush();
  assert.equal(a.puts.length, 0);
  assert.deepEqual(a.pending, {});
  assert.deepEqual(a.stored, [...others, own('1', { done: true })]);
  a.leave();
  a.open();
  assert.equal(a.boxes.list[0].input.checked, true);
});

test('ticks of the next account go out as soon as a hanging request of the previous one ends', async () => {
  const a = app();
  a.BK.settings[PENDING] = { S1: true };
  a.BK.settings['homework.pending.b'] = { S2: true };
  a.BK.events.emit('online');
  await flush();
  a.BK.profile = { id: 'b' };
  a.BK.session++;
  a.BK.events.emit('online');
  await flush();
  assert.equal(a.puts.length, 1);
  a.puts[0].reject(new Error('profile_changed'));
  await flush();
  assert.deepEqual(a.puts.map(p => p.opts.pid), ['a', 'b']);
});

test('own tasks are hidden from privacy mode and one-time profiles; old records count as tests', async () => {
  const a = app({ saved: [{ key: 'own:old', title: 'Old', date: '2026-10-20', sid: '1' }, { key: 'hw:1', weight: 1 }, null] });
  assert.deepEqual(plain(a.BK.ownTasks.list()), [{ key: 'own:old', kind: 'test', title: 'Old', sid: '1', subject: '', date: '2026-10-20', weight: null, done: false }]);
  a.BK.settings['mod.privacy'] = true;
  assert.equal(a.BK.ownTasks.list().length, 0);
  assert.equal(await a.BK.ownTasks.remove('own:old'), false);
  a.BK.settings['mod.privacy'] = false;
  a.BK.profile.oneTime = true;
  assert.equal(a.BK.ownTasks.list().length, 0);
  assert.equal(await a.BK.ownTasks.save(own('2')), false);
});

test('the sheet checks its input, stays open when saving fails and asks the school for nothing', async () => {
  const fail = { save: true }, a = app({ fail });
  a.BK.ownTasks.edit({ sid: ' 2', subject: 'Art', date: '', kind: 'hw' });
  await flush();
  assert.deepEqual(Array.from(a.fields['Předmět'].options, o => o.label), ['Bez předmětu', 'Art', 'Math']);
  a.buttons['Uložit']();
  assert.ok(a.fields['Co je potřeba udělat'].error);
  a.fields['Co je potřeba udělat'].type(' Paint ');
  a.fields.Datum.type('2026-10-11');
  a.buttons['Uložit']();
  assert.ok(a.fields.Datum.error);
  a.fields.Datum.type('2026-10-12');
  a.buttons['Uložit']();
  await flush();
  assert.equal(a.sheets, 1);
  fail.save = false;
  a.buttons['Uložit']();
  await flush();
  assert.equal(a.sheets, 0);
  assert.equal(a.stored.length, 1);
  assert.deepEqual({ ...a.stored[0], key: '' }, { key: '', kind: 'hw', title: 'Paint', sid: ' 2', subject: 'Art', date: '2026-10-12', weight: null, done: false });
  assert.equal(a.puts.length + a.listed, 0);
});

test('an old record without a subject name gets it from the saved subjects', async () => {
  const a = app({ saved: [{ key: 'own:old', title: 'Old', date: '2026-10-20', sid: '2' }] });
  a.BK.ownTasks.edit(a.BK.ownTasks.list()[0]);
  await flush();
  assert.deepEqual(Array.from(a.fields['Předmět'].options, o => o.label), ['Bez předmětu', 'Art', 'Math']);
  a.buttons['Uložit']();
  await flush();
  assert.equal(a.stored[0].subject, 'Art');
});

test('own homework shows even when the school list never loaded', () => {
  const a = app({ saved: [own('1')] });
  a.broken();
  assert.match(a.text, /Read 1.*load failed/);
});

test('a tick is saved before it is sent and survives leaving the screen and a timeout', async () => {
  const a = app();
  a.open();
  a.boxes.list[0].tick(true);
  assert.deepEqual(a.pending, { S1: true });
  a.leave();
  a.puts[0].reject({ offline: true });
  await flush();
  assert.deepEqual(a.pending, { S1: true });
  const timer = a.timers.at(-1);
  assert.equal(timer.ms, 60000);
  timer.fn();
  assert.equal(a.puts[1].opts.auto, true);
  a.puts[1].resolve({ data: true });
  await flush();
  assert.deepEqual(a.pending, {});
  assert.equal(a.timers.filter(x => x.fn && x !== timer).length, 0, 'nothing waits, nothing runs');
});

test('a tick stays saved until the list that contains it has arrived', async () => {
  const fail = { list: true }, a = app({ fail });
  a.open();
  a.boxes.list[0].tick(true);
  a.puts[0].resolve({ data: true });
  await flush();
  assert.deepEqual(a.pending, { S1: true });
  fail.list = false;
  a.BK.events.emit('online');
  await flush();
  assert.deepEqual(a.pending, {});
  assert.equal(a.puts.length, 1, 'a delivered tick is not sent again');
});

test('a tick changed twice while the list loads is not cleared by the first answer', async () => {
  const a = app(), lists = [];
  a.open();
  a.BK.api.fetch = () => new Promise(resolve => lists.push(() => resolve({ data: { Homeworks: [] } })));
  a.boxes.list[0].tick(true);
  a.puts[0].resolve({ data: true });
  await flush();
  a.boxes.list[0].tick(false);
  a.boxes.list[0].tick(true);
  lists[0]();
  await flush();
  assert.deepEqual(a.pending, { S1: true });
  a.puts[1].resolve({ data: true });
  await flush();
  lists[1]();
  await flush();
  assert.match(a.puts[2].path, /student-done\/true$/, 'the school hears the last choice');
});

test('ticks stay saved until the screen shows the new list, and one failing homework does not block the rest', async () => {
  const a = app();
  a.BK.setSetting(PENDING, { S1: true, S2: true });
  let drawn;
  a.BK.refresh = () => new Promise(resolve => { drawn = resolve; });
  a.BK.events.emit('online');
  a.puts[0].reject({ status: 500 });
  await flush();
  a.puts[1].resolve({ data: true });
  await flush();
  assert.deepEqual(a.pending, { S1: true, S2: true });
  drawn();
  await flush();
  assert.deepEqual(a.pending, { S1: true });
});

test('a connection that returns while an old request hangs is used as soon as that request ends', async () => {
  const a = app();
  a.BK.setSetting(PENDING, { S1: true });
  a.BK.events.emit('online');
  a.BK.events.emit('online');
  assert.equal(a.puts.length, 1);
  a.puts[0].reject({ offline: true });
  await flush();
  assert.equal(a.timers.at(-1).ms, 1);
});

test('an old answer never wipes a newer opposite tick', async () => {
  for (const answer of ['resolve', 'reject']) {
    const a = app();
    a.open();
    a.boxes.list[0].tick(true);
    a.leave();
    a.open();
    a.boxes.list[0].tick(false);
    assert.equal(a.puts.length, 1, 'one request at a time');
    a.puts[0][answer](answer === 'resolve' ? { data: true } : { status: 500 });
    await flush();
    assert.deepEqual(a.pending, { S1: false });
    assert.match(a.puts[1].path, /student-done\/false$/);
    a.puts[1].resolve({ data: true });
    await flush();
    assert.deepEqual(a.pending, {});
  }
});

test('a refused tick goes back, whether sent by a tap or from the queue', async () => {
  const a = app();
  a.open();
  a.boxes.list[0].tick(true);
  a.puts[0].resolve({ data: false });
  await flush();
  assert.equal(a.boxes.list[0].input.checked, false);
  assert.deepEqual(a.pending, {});
  assert.equal(a.toasts.length, 1);
  a.context.navigator.onLine = false;
  a.leave();
  a.open();
  a.boxes.list[0].tick(true);
  assert.equal(a.puts.length, 1);
  a.context.navigator.onLine = true;
  a.BK.events.emit('online');
  a.puts[1].reject({ status: 400 });
  await flush();
  assert.equal(a.boxes.list[0].input.checked, false);
  assert.deepEqual(a.pending, {});
  assert.equal(a.toasts.length, 2);
});

test('a tick stays when the school asks to sign in again, whether sent by a tap or from the queue', async () => {
  const signedOut = { status: 401, authRequired: true }, a = app();
  a.open();
  a.boxes.list[0].tick(true);
  a.puts[0].reject(signedOut);
  await flush();
  // The sheet was answered: the tick is sent once more, without opening it again.
  assert.equal(a.puts.length, 2);
  assert.equal(a.puts[1].opts.auto, true);
  a.puts[1].reject(signedOut);
  await flush();
  assert.deepEqual(a.pending, { S1: true });
  assert.equal(a.boxes.list[0].input.checked, true);
  assert.equal(a.toasts.length, 0);
  assert.equal(a.timers.filter(x => x.fn).length, 1);
  a.BK.events.emit('resume');
  a.puts[2].reject({ offline: true });
  await flush();
  assert.equal(a.timers.filter(x => x.fn).length, 1);
  a.BK.events.emit('pause');
  assert.equal(a.timers.filter(x => x.fn).length, 0);
});

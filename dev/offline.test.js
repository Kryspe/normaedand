'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const noop = () => {};
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate); };

// The real core with a fake bridge: saved holds the phone's copies, reply answers for the server.
function app(reply) {
  const listeners = {}, navigator = { onLine: true };
  const win = { addEventListener: (k, fn) => { listeners[k] = fn; }, removeEventListener: noop };
  const context = vm.createContext({ window: win, document: { addEventListener: noop }, navigator, console, URLSearchParams });
  const load = name => vm.runInContext(readFileSync(join(__dirname, '../assets/js/' + name + '.js'), 'utf8'), context, { filename: name });
  load('core');
  const BK = win.BK, saved = {}, asked = [], puts = [];
  const node = (...children) => ({ children, append(...x) { this.children.push(...x); }, replaceChildren(...x) { this.children = x; } });
  BK.util.h = (tag, attrs, ...children) => Object.assign(node(...children), { textContent: '' });
  BK.I18N_DICT = {};
  BK.t = (s, vars = {}) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const label = { textContent: '' };
  const button = { classList: { toggle: noop }, querySelector: () => label };
  BK.ui = { button: o => Object.assign(button, o), section: s => s, list: rows => rows, row: o => o, card: s => s };
  BK.sanitize = { toText: s => s };
  BK.homeworkPending = () => ({});
  BK.mods = { get: (key, fallback) => puts.at(-1)?.[1] ?? fallback, put: (key, value) => puts.push([key, value]) };
  BK.native.call = async (name, method, path) => {
    const key = path.split('?date=')[1] || path;
    if (name === 'peek') return saved[path] || null;
    asked.push(key);
    const r = await reply(path) || { ok: true, status: 200, body: path === '/api/3/subjects' ? '{"Subjects":[{"SubjectID":" 1"},{"SubjectID":" 1"},{"SubjectID":"2"},{}]}' : '{}' };
    if (r.ok && !r.fromCache) saved[path] = { body: r.body, ts: Date.now() };
    return r;
  };
  let render;
  BK.route = (_, def) => { render = def.render; };
  load('views/offline');
  BK.profile = { id: 'alice' };
  BK.user.data = { EnabledModules: [{ Module: 'Timetable' }, { Module: 'Homeworks' }, { Module: 'Subjects', Rights: ['ShowSubjectThemes'] }] };
  const el = node();
  const open = () => { el.children = []; return render(el); };
  const page = () => ({ label: label.textContent, status: el.children[0].children[1].textContent,
    rows: Array.from(el.children[1].children.filter(Array.isArray), rows => Array.from(rows, r => r.title + (r.meta ? ': ' + r.meta : ''))) });
  return { BK, open, page, button, asked, puts, listeners, navigator };
}

test('saves eight weeks and every subject once, then shows what is on the phone', async () => {
  const { BK, open, page, button, asked, puts } = app(noop);
  open();
  await flush();
  assert.deepEqual(page().rows, [['Rozvrh: Zatím nestaženo', 'Stálý rozvrh: Zatím nestaženo', 'Domácí úkoly: Zatím nestaženo', 'Témata hodin: Zatím nestaženo', 'Offline přílohy: Vypnuto']]);
  await button.onClick();
  await flush();
  const monday = BK.util.mondayOf(BK.util.isoDate());
  const weeks = [-4, -3, -2, -1, 0, 1, 2, 3].map(n => BK.util.isoDate(BK.util.addDays(monday, 7 * n)));
  assert.deepEqual(asked.filter(x => /^\d{4}-/.test(x)).sort(), weeks);
  assert.deepEqual(asked.filter(x => x.includes('/themes/')), ['/api/3/subjects/themes/%201', '/api/3/subjects/themes/2']);
  assert.equal(new Set(asked).size, asked.length);
  assert.deepEqual([page().label, page().status, puts.length], ['Uložit vše', 'Uloženo právě teď', 1]);
  assert.deepEqual(page().rows[0].slice(0, 4), ['Rozvrh: 8 z 8 týdnů · právě teď', 'Stálý rozvrh: Právě teď', 'Domácí úkoly: Právě teď', 'Témata hodin: 2 z 2 předmětů · právě teď']);
});

test('a failed item offers another try, which asks only for what is missing', async () => {
  let broken = true;
  const { open, page, button, asked, puts } = app(path => broken && path.endsWith('/themes/2') ? { ok: false, status: 500 } : null);
  open();
  await button.onClick();
  await flush();
  assert.equal(page().label, 'Zkusit znovu');
  assert.match(page().status, /^Uloženo (\d+) z (\d+)$/);
  assert.equal(puts.length, 0);
  assert.equal(page().rows[0][3], 'Témata hodin: 1 z 2 předmětů · právě teď');
  broken = false;
  asked.length = 0;
  await button.onClick();
  assert.deepEqual(asked, ['/api/3/subjects', '/api/3/subjects/themes/2']);
  assert.equal(puts.length, 1);
});

test('what the school refuses is not shown as missing after a save, and one failure keeps the count honest', async () => {
  let failing = false;
  const { BK, open, page, button, puts } = app(path => path.endsWith('/themes/2') ? { ok: false, status: 404 } :
    path.endsWith('/themes/3') && failing ? { ok: false, status: 500 } :
    path.endsWith('/subjects') ? { ok: true, status: 200, body: '{"Subjects":[{"SubjectID":"1"},{"SubjectID":"2"},{"SubjectID":"3"}]}' } : null);
  open();
  failing = true;
  await button.onClick();
  await flush();
  assert.equal(page().rows[0][3], 'Témata hodin: 1 z 3 předmětů · právě teď');
  failing = false;
  await button.onClick();
  await flush();
  assert.equal(page().rows[0][3], 'Témata hodin: 2 z 2 předmětů · právě teď');
  puts.at(-1)[1].none.push('/api/3/timetable/permanent');
  BK.api.peek = async () => null;
  open();
  await flush();
  assert.deepEqual(page().rows[0].slice(0, 2), ['Rozvrh: Zatím nestaženo', 'Domácí úkoly: Zatím nestaženo']);
});

test('a save goes on after leaving, a second page shows it, an account switch ends it quietly', async () => {
  const held = [];
  const { BK, open, page, button, puts } = app(() => new Promise(done => held.push(done)));
  const leave = open();
  const run = button.onClick();
  await flush();
  assert.equal(page().label, 'Načítám');
  held.shift()();
  await flush();
  assert.equal(held.length, 3);
  leave();
  held.shift()();
  await flush();
  open();
  assert.match(page().label, /^1\/\d+$/);
  assert.equal(button.disabled, true);
  BK.beginSession();
  held.splice(0).forEach(done => done());
  await run;
  assert.deepEqual([held.length, puts.length], [0, 0]);
  open();
  assert.deepEqual([page().label, button.disabled], ['Uložit vše', false]);
});

test('offline the button waits, and screenshot mode hides the names of waiting work', async () => {
  const { BK, open, page, button, listeners, navigator } = app(noop);
  open();
  await button.onClick();
  BK.homeworkPending = () => ({ 7: true });
  BK.native.call = async (name, method, path) => path.includes('homeworks') ? { body: '{"Homeworks":[{"ID":7,"Subject":{"Name":"Fyzika"},"Content":"Strana 4"}]}', ts: 1 } : null;
  BK.komens = { waitingRows: () => [{ title: 'Omluvenka' }], waitingFlags: () => 2 };
  open();
  await flush();
  assert.deepEqual(page().rows[0], ['Omluvenka', 'Potvrzení zpráv', 'Fyzika: Strana 4']);
  BK.mod = id => id === 'privacy';
  navigator.onLine = false;
  listeners.offline();
  assert.deepEqual([button.disabled, page().status], [true, 'K uložení je potřeba připojení.']);
  open();
  await flush();
  assert.equal(page().rows[0][2], 'Domácí úkol');
});

'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const noop = () => {};
function app(now = '2026-09-29T08:45:00', timers = {}) {
  const doc = { readyState: 'loading', addEventListener: noop, getElementById: () => null };
  const context = vm.createContext({ window: { addEventListener: noop }, document: doc, URLSearchParams, requestAnimationFrame: f => f(),
    console, navigator: { onLine: false }, setInterval: noop, clearInterval: noop, setTimeout: noop, clearTimeout: noop, ...timers,
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } }
  });
  function load(name) {
    vm.runInContext(readFileSync(join(__dirname, '../assets/js/' + name + '.js'), 'utf8'), context, { filename: name });
  }
  load('core');
  const BK = context.window.BK;
  BK.profile = { id: 'alice', userType: 'Student' };
  BK.profiles = [BK.profile, { id: 'bob' }];
  BK.ui = { toast: noop, skeleton: noop, setActions: noop, avatar: noop, closeAll: noop };
  BK.uiStyle = { current: () => 'modern' };
  BK.themes = { family: () => BK.uiStyle.current() === 'modern' ? 'apple' : 'classic' };
  BK.native.setSetting = async () => true;
  load('i18n-dict');
  load('i18n');
  load('daybook');
  load('main');
  BK.user.set({ EnabledModules: [{ Module: 'Timetable' }, { Module: 'Marks', Rights: ['ShowMarks'] }] });
  return { BK, load, doc, win: context.window };
}

test('changing accounts invalidates replies, pending badge reads and an old editor', async () => {
  const { BK } = app();
  const replies = [];
  BK.native.call = (name, ...args) => new Promise(resolve => {
    const pid = name === 'peek' ? args[3] : JSON.parse(args[3]).pid;
    assert.equal(pid, 'alice');
    replies.push(resolve);
  });
  const user = BK.api.get('/api/3/user');
  const badges = BK.updateBadges(false);
  BK.beginSession();
  BK.profile = BK.profiles[1];
  replies.forEach(resolve => resolve({ ok: true, body: '{"Subjects":[{"Marks":[{"Id":"1","IsNew":true}]}]}' }));
  await assert.rejects(user, /profile_changed/);
  await badges;
  assert.equal(BK.badges.marks, undefined);
  await assert.rejects(BK.api.post('/api/3/komens/concept', {}, { pid: 'alice' }), /profile_changed/);
});

test('marks count only unseen new work, independently for each profile', async () => {
  const { BK } = app();
  BK.native.call = async () => ({ body: JSON.stringify({ Subjects: [{ Marks: [{ Id: 'old' }, { Id: 'a', IsNew: true }] }] }) });
  await BK.setSetting('marks.seen', ['a']);
  await BK.updateBadges(false);
  assert.equal(BK.badges.marks, 0);
  BK.beginSession();
  BK.profile = BK.profiles[1];
  await BK.updateBadges(false);
  assert.equal(BK.badges.marks, 1);
  BK.profile = { id: 'guest', oneTime: true };
  BK.native.setSetting = () => assert.fail('temporary data persisted');
  await BK.setSetting('marks.seen', ['a']);
  assert.deepEqual(BK.setting('marks.seen'), ['a']);
});

test('a cancelled password sheet stays closed for reads until the user asks again, never for writes', async () => {
  const { BK } = app();
  let prompts = 0, ok = false;
  BK.reloginHandler = async () => { prompts++; return ok; };
  BK.native.call = async () => ({ ok: false, status: 401, authRequired: true });
  const read = () => assert.rejects(BK.api.get('/api/3/marks'), e => e.authRequired);
  await Promise.all([read(), read()]);
  await read();
  assert.equal(prompts, 1);
  await assert.rejects(BK.api.put('/api/3/homeworks/1/student-done/true', ''));
  assert.equal(prompts, 2);
  await read();
  await assert.rejects(BK.api.put('/api/3/homeworks/1/student-done/true', '', { auto: true }));
  assert.equal(prompts, 2);
  BK.allowRelogin();
  await read();
  assert.equal(prompts, 3);
  ok = true;
  await BK.relogin();
  await read();
  assert.equal(prompts, 5);
  ok = false;
  await read();
  BK.beginSession();
  await read();
  assert.equal(prompts, 7);
});

test('a forced reload during a hanging request asks once more and hides the superseded answer', async () => {
  const { BK } = app();
  const replies = [], seen = [], errors = [];
  BK.native.call = name => name === 'peek' ? Promise.resolve(null) : new Promise(r => replies.push(r));
  const flush = () => new Promise(setImmediate);
  const loader = BK.load(BK.Q.marks, d => seen.push(d), { error: e => errors.push(e) });
  await flush();
  loader.reload(false);
  let settled = false;
  const forced = loader.reload(true).then(() => { settled = true; });
  loader.reload(true);
  assert.equal(replies.length, 1);
  replies[0]({ ok: false, status: 0, offline: true, error: 'network: timeout' });
  await flush();
  assert.equal(replies.length, 2);
  assert.equal(settled, false);
  loader.reload(true);
  replies[1]({ ok: true, status: 200, body: '"old"', offline: true, fromCache: true });
  await flush();
  assert.equal(replies.length, 3);
  replies[2]({ ok: true, status: 200, body: '"new"' });
  await forced;
  assert.deepEqual([seen.join(), errors.length, replies.length], ['new', 0, 3]);
});

test('prefetch runs three at a time, skips young copies and counts only answers from the server', async () => {
  const { BK } = app();
  const spec = path => ({ method: 'GET', path, body: '' });
  BK.Q.prefetchList = () => ['loaded', 'young', 'old', 'cached', 'broken'].map(spec);
  let running = 0, most = 0;
  const calls = [], steps = [];
  BK.native.call = async (name, method, path) => {
    if (name === 'peek') return path === 'young' || path === 'young-extra' ? { body: '1', ts: Date.now() - 14 * 60000 } : path === 'old' ? { body: '1', ts: Date.now() - 16 * 60000 } : null;
    calls.push(path);
    most = Math.max(most, ++running);
    await new Promise(setImmediate);
    running--;
    if (path === 'broken') return { ok: false, status: 500 };
    if (path === 'denied') return { ok: false, status: 403 };
    if (path === 'missing') return { ok: false, status: 404 };
    return { ok: true, status: 200, body: '1', offline: path === 'cached', fromCache: path === 'cached' };
  };
  const r = await BK.prefetch([spec('loaded')], ['young-extra', 'denied', 'missing', 'extra', 'old'].map(spec), (done, total) => steps.push([done, total]));
  assert.deepEqual({ ...r }, { done: 4, total: 6, failed: 2 });
  assert.equal(calls.slice().sort().join(), 'broken,cached,denied,extra,missing,old');
  assert.equal(most, 3);
  assert.equal(steps.length, 8);
  assert.deepEqual(steps.at(-1), [4, 6]);
  assert.deepEqual({ ...await BK.prefetch(['loaded', 'young', 'old', 'cached', 'broken'].map(spec)) }, { done: 0, total: 0, failed: 0 });
});

test('a day at school does not download the same steady lists again and again', async () => {
  const { BK } = app(undefined, { navigator: { onLine: true } });
  BK.router.current = () => ({ hash: '#/nastaveni' });
  BK.homeData = { openHomework: d => d.Homeworks };
  BK.user.data = { EnabledModules: [{ Module: 'Marks', Rights: ['ShowMarks'] }] };
  const Q = BK.Q, half = Date.now() - 50 * 60000;
  Q.prefetchList = () => [Q.permanent, Q.events, Q.eventsMy, Q.subjects, Q.subjectThemes('M'), Q.substitutions, Q.komensReceived];
  let calls = [], age = half;
  BK.native.call = async (name, method, path) => {
    if (name === 'peek') return { body: '{}', ts: age };
    calls.push(path.replace('/api/3/', ''));
    await new Promise(resolve => setTimeout(resolve, 5));
    return { ok: true, status: 200, body: '{}' };
  };
  await BK.prefetch();
  assert.equal(calls.splice(0).join(), 'subjects/themes/M,substitutions,komens/messages/received');
  await BK.prefetch([], [], noop);
  assert.equal(calls.splice(0).length, 7);
  await BK.updateBadges(true);
  assert.equal(calls.splice(0).join(), 'marks');
  age = Date.now();
  await BK.updateBadges(true);
  assert.equal(calls.length, 0);
  // A list the page is still waiting for is not asked for twice; a consent just given is counted again.
  age = half;
  BK.user.data.EnabledModules.push({ Module: 'Gdpr', Rights: [] });
  await Promise.all([BK.api.fetch(Q.marks), BK.updateBadges(true)]);
  assert.equal(calls.splice(0).sort().join(), 'gdpr/consents/person/new,marks');
  age = Date.now();
  await BK.updateBadges(true);
  assert.equal(calls.splice(0).join(), 'gdpr/consents/person/new');
  // Nothing can be saved for a one-time profile.
  age = 0;
  BK.profile = { id: 'guest', oneTime: true };
  BK.onResume();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(calls.includes('substitutions'), false);
});

test('prefetch stops when the account changes', async () => {
  const { BK } = app();
  BK.Q.prefetchList = () => Array.from({ length: 9 }, (_, i) => ({ method: 'GET', path: '/' + i, body: '' }));
  let calls = 0, steps = 0;
  BK.native.call = async name => {
    if (name === 'peek') return null;
    if (++calls === 3) BK.beginSession();
    return { ok: true, status: 200, body: '1' };
  };
  await BK.prefetch([], [], () => steps++);
  assert.equal(calls, 3);
  assert.equal(steps, 0);
});

test('a resume outside Today reports the account data as fresh only when the server answered', async () => {
  for (const offline of [false, true]) {
    const { BK } = app(undefined, { navigator: { onLine: true } });
    BK.router.current = () => ({ hash: '#/nastaveni' });
    BK.Q.prefetchList = () => [];
    BK.native.call = async () => ({ ok: true, status: 200, body: '{}', ts: 5, offline, fromCache: offline });
    const seen = [];
    BK.events.on('freshness', st => seen.push(st.key, st.ts, !!st.offline));
    BK.onResume();
    await new Promise(setImmediate);
    assert.deepEqual(seen, offline ? [] : ['user', 5, false]);
  }
});

test('an offline launch reports the age of the account data after the first page is up', async () => {
  let boot;
  const { BK } = app(undefined, {
    document: { readyState: 'loading', getElementById: () => null, documentElement: { classList: { add: noop } }, fonts: { load: async () => {} },
      addEventListener(name, fn) { if (name === 'DOMContentLoaded') boot = fn; } },
    getComputedStyle: () => ({ getPropertyValue: () => 'serif' }), location: { hash: '#/more' }
  });
  BK.ui.init = BK.themes.apply = BK.setLanguage = noop;
  BK.native.insets = async () => {};
  BK.native.launchRoute = async () => '';
  BK.native.profiles = async () => BK.profiles;
  BK.native.activeProfile = async () => BK.profile;
  BK.native.call = async name => name === 'peek' ? { body: '{}', ts: 5 } : null;
  const seen = [];
  BK.router.start = () => seen.push('page');
  BK.events.on('freshness', st => seen.push(st.key, st.ts, st.offline));
  boot();
  await new Promise(setImmediate);
  assert.deepEqual(seen, ['page', 'user', 5, true]);
});

test('the homework badge counts open homework and follows a tick made offline', async () => {
  const { BK } = app();
  BK.homeData = { openHomework: d => d.Homeworks.filter(x => !BK.setting('homework.pending.alice', {})[x.ID]) };
  BK.native.call = async () => ({ body: '{"Homeworks":[{"ID":"a"},{"ID":"b"}]}' });
  const shown = [];
  BK.events.on('badges', b => shown.push(b.homework));
  await BK.countHomework();
  await BK.setSetting('homework.pending.alice', { a: true });
  await new Promise(setImmediate);
  assert.deepEqual(shown, [2, 1]);
});

test('the regular timetable becomes a dated week without notes from another week', () => {
  const { BK } = app();
  const atom = { HourId: 3, Start: 0, Duration: 1, GroupIds: ['g'], ClassIds: ['c'], SubjectId: 's', TeacherId: 't', RoomId: 'r', CycleIds: ['1'] };
  const extra = { PlannedClasification: { Description: 'Test' }, Change: {}, HomeworkIds: ['h'], Theme: 'x', AssistantIds: [] };
  const data = { Hours: [{ Id: 3 }], Cycles: [{ Id: '1' }], Days: [1, 5, 7].map(DayOfWeek => ({ DayOfWeek, Date: '2020-01-01', DayType: 'Holiday', Atoms: [{ ...atom, ...extra }] })) };
  const before = JSON.stringify(data);
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/Prague';
  try {
    const dates = monday => BK.regularWeek(data, monday).Days.map(d => d.Date).join();
    assert.equal(dates(BK.util.parseDay('2026-12-28')), '2026-12-28,2027-01-01,2027-01-03');
    assert.equal(dates('2027-03-22'), '2027-03-22,2027-03-26,2027-03-28');
    assert.equal(dates(BK.util.parseDay('2027-03-29')), '2027-03-29,2027-04-02,2027-04-04');
    assert.equal(dates(BK.util.parseDay('2026-10-19')), '2026-10-19,2026-10-23,2026-10-25');
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  const week = JSON.parse(JSON.stringify(BK.regularWeek(data, '2026-12-28')));
  assert.equal(week.regular, true);
  assert.deepEqual(week.Hours, data.Hours);
  assert.deepEqual(week.Days[0], { Date: '2026-12-28', DayOfWeek: 1, Atoms: [atom] });
  assert.equal(JSON.stringify(data), before);
  for (const bad of [null, {}, { Days: [] }, { ...data, Cycles: [{ Id: '1' }, { Id: '2' }] }]) assert.equal(BK.regularWeek(bad, '2026-12-28'), null);
  assert.ok(BK.regularWeek({ Days: data.Days }, '2026-12-28'));
});

test('reauthentication retries the inbox read, never the concurrent send', async () => {
  const { BK } = app();
  const attempts = [];
  let prompts = 0;
  BK.reloginHandler = async () => { prompts++; return true; };
  BK.native.call = async (_, method, path) => {
    attempts.push(path);
    if (attempts.length <= 2) return { ok: false, authRequired: true, status: 401 };
    return { ok: true, status: 204, body: '' };
  };
  const inbox = BK.Q.komensReceived.path;
  const send = '/api/3/komens/message';
  const [read, write] = await Promise.allSettled([BK.api.post(inbox, {}), BK.api.post(send, {})]);
  assert.equal(read.value.status, 204);
  assert.equal(write.reason.status, 401);
  assert.equal(prompts, 1);
  assert.deepEqual(attempts, [inbox, send, inbox]);
});

test('a stale widget cannot open the same lesson under a different account', () => {
  const { BK } = app();
  const opened = [];
  BK.go = route => opened.push(route);
  BK.switchProfile = (pid, route) => opened.push([pid, route]);
  const target = '#/rozvrh?date=2026-09-29&hour=4&atom=1';
  for (const id of ['gone', '', 'bob', 'alice', 'alice']) BK.openRoute(target + '&pid=' + id);
  assert.deepEqual(opened, [['bob', target], target, target]);
});

test('the home screen shortcut opens the inbox like the Messages tab, the box list without the right or in classic', async () => {
  const { BK } = app();
  const opened = [];
  BK.go = route => opened.push(route);
  const tap = async route => { BK.onRoute(route); await Promise.resolve(); };
  await tap('#/komens');
  BK.user.set({ EnabledModules: [{ Module: 'Komens', Rights: ['ShowReceivedMessages'] }] });
  await tap('#/komens');
  await tap('#/ukoly');
  BK.uiStyle.current = () => 'classic';
  await tap('#/komens');
  assert.deepEqual(opened, ['#/komens', '#/komens/prijate', '#/ukoly', '#/komens']);
});

test('a shortcut tapped on a cold start waits for the saved rights', async () => {
  const { BK, doc } = app();
  const opened = [];
  let answer;
  const saved = new Promise(resolve => { answer = resolve; });
  doc.getElementById = () => ({});
  BK.go = route => opened.push(route);
  BK.loadProfiles = async () => { BK.profile = { id: 'alice' }; };
  BK.loadSettings = async () => ({});
  BK.api.peek = () => saved;
  BK.updateBadges = async () => {};
  await BK.afterLogin(BK.profile);
  BK.onRoute('#/komens');
  await new Promise(setImmediate);
  assert.deepEqual(opened, [BK.home]);
  answer({ data: { EnabledModules: [{ Module: 'Komens', Rights: ['ShowReceivedMessages'] }] } });
  await new Promise(setImmediate);
  assert.deepEqual(opened, [BK.home, '#/komens/prijate']);
});

test('a fresh client opens Minimal Teal, while saved themes and switches survive loading preferences', async () => {
  const { BK } = app();
  BK.native.settings = async () => ({});
  await BK.loadSettings();
  assert.equal(BK.setting('theme'), 'daybook-teal-dark');
  assert.equal(BK.mod('privacy'), false);
  BK.native.settings = async () => ({ theme: 'baka-light', 'mod.privacy': true, 'mod.compact': 'false' });
  await BK.loadSettings();
  assert.equal(BK.setting('theme'), 'baka-light');
  assert.equal(BK.mod('privacy'), true);
  assert.equal(BK.mod('compact'), false);
});

test('search and edit dashboard mods without changing account permissions or the full menu', () => {
  const { BK, load } = app();
  const switches = new Map(), checks = new Map(), writes = [], buttons = [];
  let search, reset;
  const rows = new Map();
  BK.native.setSetting = async (key, value) => { writes.push([key, JSON.parse(value)]); return { ok: true }; };
  function node(tag, attrs, ...items) {
    const el = { ...attrs, tag, children: items.flat(), hidden: false,
      append: noop, appendChild: noop, replaceChildren(...rows) { this.children = rows; },
      querySelectorAll(tag) { return this.children.filter(n => n.tag === tag); }
    };
    if (el.class === 'mod-item') rows.set(items.find(item => item.tag === 'label'), el);
    return el;
  }
  function control(o, map) {
    const c = { el: node('label'), input: { focus: noop }, checked: () => !!o.checked,
      set(value) { o.checked = value; o.onChange(value); } };
    map.set(BK.t(o.label), c);
    return c;
  }
  BK.util.h = node;
  Object.assign(BK.ui, {
    field: o => search = { value: () => search.text, set(text) { search.text = text; o.onInput(text); } },
    section: noop, list: items => node('section', null, items), icon: noop, row: o => node('a', o),
    button: o => reset = o.onClick,
    toggle: o => control(o, switches), checkbox: o => control(o, checks),
    iconButton(icon, label, click) {
      const button = node('button', { icon, label, click, focus: noop });
      buttons.push(button);
      return button;
    }
  });
  load('views/mods');
  const render = path => BK.router.match(path).route.def.render(node('main'));
  render('#/mods');
  search.set('room TIMETABLE');
  const visible = () => [...switches.keys()].filter(name => rows.get(switches.get(name).el)?.hidden === false);
  assert.deepEqual(visible(), ['Room first']);
  switches.get('Room first').set(true);
  search.set('');
  checks.get('Enabled only').set(true);
  assert.deepEqual(visible(), ['Room first']);
  switches.get('Room first').set(false);
  assert.deepEqual(visible(), []);
  checks.get('Enabled only').set(false);
  const dashboard = switches.get('Custom dashboard');
  const edit = rows.get(dashboard.el).children.find(item => item.href);
  assert.equal(edit['aria-label'], 'Configure Custom dashboard');
  dashboard.set(true);
  const close = render(edit.href);
  const ids = () => Array.from(BK.dashboardModules(), m => m.id);
  assert.deepEqual(ids(), ['timetable', 'marks']);
  assert.equal(buttons[0].disabled, true);
  buttons[1].click();
  assert.deepEqual(ids(), ['marks', 'timetable']);
  checks.get('Timetable').set(false);
  assert.deepEqual(ids(), ['marks']);
  assert.deepEqual(Array.from(BK.visibleModules(), m => m.id), ['timetable', 'marks']);
  assert.equal(writes.at(-1)[0], 'mod.layout.alice');
  BK.profile = BK.profiles[1];
  assert.deepEqual(ids(), ['timetable', 'marks']);
  BK.profile = BK.profiles[0];
  dashboard.set(false);
  assert.deepEqual(ids(), ['timetable', 'marks']);
  dashboard.set(true);
  assert.deepEqual(ids(), ['marks']);
  BK.user.set({ EnabledModules: [{ Module: 'Timetable' }] });
  assert.deepEqual(ids(), [], 'saved order cannot restore a revoked module');
  reset();
  assert.deepEqual(ids(), ['timetable']);
  close();
  BK.profile = { id: 'guest', oneTime: true };
  const persisted = writes.length;
  dashboard.set(true);
  assert.equal(BK.mod('dashboard'), true);
  assert.equal(writes.length, persisted);
});

test('tracking excludes cache, writes and login retries and resets its baseline across pauses', async () => {
  const { BK, load } = app();
  load('views/mods');
  const seen = [];
  BK.events.on('response', e => seen.push([e.pid, e.data.id]));
  let reply;
  BK.native.call = async () => reply;
  for (const opts of [{}, { fromCache: true }, { offline: true }]) {
    reply = { ok: true, status: 200, body: '{"id":"grade"}', ...opts };
    await BK.api.fetch(BK.Q.marks);
  }
  reply = { ok: true, status: 200, body: '{"id":"message"}' };
  await BK.api.post('/api/3/komens/message', {});
  await BK.api.fetch(BK.Q.komensReceived);
  assert.deepEqual(seen, [['alice', 'grade'], ['alice', 'message']]);
  await BK.setSetting('mod.gradeLogger', true);
  const old = BK.mods.epoch('gradeLogger');
  await BK.setSetting('mod.safeMode', true);
  assert.equal(BK.mod('gradeLogger'), false);
  await BK.setSetting('mod.safeMode', false);
  assert.equal(BK.mod('gradeLogger'), true);
  assert.notEqual(BK.mods.epoch('gradeLogger'), old);
});

test('navigation skips inaccessible shortcuts and guest data never reaches another account or disk', async () => {
  const { BK, load } = app();
  load('views/mods');
  load('views/shortcuts');
  await BK.mods.put('navigation', ['marks', 'timetable', 'marks']);
  assert.deepEqual(Array.from(BK.navigationSlots()), ['marks', 'timetable', '']);
  BK.user.set({ EnabledModules: [{ Module: 'Timetable' }] });
  assert.deepEqual(Array.from(BK.navigationSlots()), ['', 'timetable', '']);
  await BK.mods.put('lessonNotes', 'private');
  BK.profile = BK.profiles[1];
  assert.equal(BK.mods.get('lessonNotes', null), null);
  BK.profile = { id: 'guest', oneTime: true };
  BK.native.setSetting = () => assert.fail('guest data persisted');
  await BK.mods.put('lessonNotes', 'guest');
  assert.equal(BK.mods.get('lessonNotes'), 'guest');
  await BK.mods.put('lessonNotes', null);
  assert.equal(BK.mods.get('lessonNotes', 'none'), 'none');
  BK.profile = BK.profiles[0];
  assert.equal(BK.mods.get('lessonNotes'), 'private');
});

test('QuickSwitcher links to offline results without reading hidden or unauthorized records', async () => {
  const { BK, load, doc } = app();
  doc.body = { classList: { contains: () => false } };
  let input, box;
  BK.util.h = () => ({ replaceChildren(...rows) { this.rows = rows; } });
  BK.ui.row = o => o;
  BK.ui.field = o => input = { focus: noop, value: () => input.text, set(text) { input.text = text; o.onInput(); } };
  BK.ui.sheet = o => { box = o.content[1]; return { close: o.onClose }; };
  load('views/mods');
  load('views/shortcuts');
  await BK.setSetting('mod.quickSwitcher', true);
  const reads = [];
  BK.api.peek = async (_, path) => {
    reads.push(path);
    if (path === BK.Q.marks.path) return { data: { Subjects: [
      { Subject: { Name: 'Čeština' }, Marks: [{ Id: 'h/a', Caption: 'Příběh' }] }
    ] } };
    return null;
  };
  BK.quickSwitcher();
  input.set('pribeh');
  await Promise.resolve();
  assert.equal(box.rows[0].href, '#/znamky?mark=h%2Fa');
  assert.equal(reads.some(path => path.includes('komens')), false);
  const n = reads.length;
  await BK.setSetting('mod.privacy', true);
  BK.quickSwitcher();
  input.set('pribeh');
  assert.equal(box.rows.some(row => row.href), false);
  assert.equal(reads.length, n);
  for (const query of ['gestures', 'CustomGestures']) {
    input.set(query);
    assert.equal(box.rows[0].href, '#/mods/customGestures');
  }
});

test('swipes and long presses follow current rights, gesture bindings and safe mode', async () => {
  let hold;
  const { BK, load, doc } = app(undefined, { setTimeout: f => { hold = f; }, clearTimeout: () => { hold = null; } });
  const listeners = {}, paths = [];
  doc.body = { classList: { contains: () => false } };
  doc.getElementById = id => id === 'appbar' ? {
    addEventListener: (type, f) => listeners[type] = f, setPointerCapture: noop
  } : null;
  BK.ui.drawer = { open: noop };
  BK.go = route => paths.push(route);
  load('views/mods');
  load('views/shortcuts');
  await BK.setSetting('mod.customGestures', true);
  await BK.mods.put('gestures', { left: 'marks', right: 'home', hold: 'timetable' });
  const start = () => listeners.pointerdown({ target: { closest: s => s === '.bar-row' }, button: 0,
    isPrimary: true, pointerId: 3, clientX: 120, clientY: 10 });
  const end = x => listeners.pointerup({ pointerId: 3, clientX: x, clientY: 11 });
  start(); end(35);
  start(); hold(); end(50);
  start(); listeners.pointercancel(); end(195);
  BK.user.set({ EnabledModules: [{ Module: 'Timetable' }] });
  start(); end(35);
  start(); end(195);
  start(); await BK.setSetting('mod.safeMode', true); end(195);
  assert.deepEqual(paths, ['#/znamky', '#/rozvrh', BK.home]);
});

test('clean share draws changed subjects and actual starts, without names, rooms, notes or cancelled lessons', async () => {
  const { BK, load } = app();
  const drawn = [];
  const pen = { fillText: v => drawn.push(v), fillRect: noop, measureText: () => ({ width: 50 }) };
  BK.util.h = (tag, attrs) => ({ ...attrs, getContext: () => pen, append: noop, replaceChildren: noop });
  Object.assign(BK.ui, { select: () => ({ el: {} }), list: noop, button: noop });
  load('views/mods');
  load('views/share-timetable');
  await BK.setSetting('mod.cleanShare', true);
  BK.load = (_, render) => render({
    School: 'Private', Class: { Name: 'Private' }, Subjects: [{ Id: 'F', Name: 'Physics', Abbrev: 'Fyz' }],
    Hours: [{ Id: 2, BeginTime: '8:45' }], Rooms: [{ Id: 1, Abbrev: 'Private' }], Teachers: [{ Id: 2, Name: 'Private' }],
    Days: [{ Date: '2026-09-29', DayType: 'WorkDay', Atoms: [
      { HourId: 2, SubjectId: 'F', TeacherId: 2, RoomId: 1, Theme: 'Private', Change: { ChangeType: 'Substitution',
        Description: 'Private', ChangeSubject: { Abbrev: 'ČJ' } } },
      { SubjectId: 'F', Start: 490 }, { SubjectId: 'F', Start: 615, Change: { ChangeType: 'Canceled' } },
      { SubjectId: 'F', Start: 650, LessonRelease: 'Released' }
    ] }]
  });
  BK.mods.list().find(m => m.id === 'cleanShare').render({ append: noop });
  assert.deepEqual(drawn.slice(-4), ['Fyz', '8:10', 'ČJ', '8:45']);
  assert.doesNotMatch(drawn.join(' '), /Private|10:15|10:50/);
});

test('a second tap replaces the open action, while keyboard and stale taps never trigger a shortcut', async () => {
  let timer;
  const { BK, doc, load } = app(undefined, { setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; } });
  doc.body = { classList: { contains: () => false } };
  load('views/mods');
  load('views/shortcuts');
  await BK.setSetting('mod.doubleTap', true);
  await BK.mods.put('doubleTap', { lesson: 'upcoming' });
  const calls = [], single = () => calls.push('open');
  const tap = BK.doubleTap('lesson', single, { upcoming: () => calls.push('next') });
  const pointer = { detail: 1, currentTarget: { isConnected: true }, preventDefault: noop };
  tap(pointer);
  assert.deepEqual(calls, []);
  tap(pointer);
  assert.equal(timer, null);
  tap({ ...pointer, detail: 0 });
  assert.deepEqual(calls, ['next', 'open']);
  tap(pointer);
  timer();
  tap(pointer);
  BK.events.emit('pause');
  assert.equal(timer, null);
  tap(pointer);
  BK.beginSession();
  timer();
  await BK.setSetting('mod.safeMode', true);
  BK.doubleTap('lesson', single, { upcoming: () => calls.push('next') })(pointer);
  assert.deepEqual(calls, ['next', 'open', 'open', 'open']);
});

test('cancelling Android authentication keeps AppLock on and safe mode off', async () => {
  const { BK, load, win } = app();
  win.Android = {};
  const actions = [], controls = {};
  BK.settings['mod.appLock'] = true;
  BK.native.appLock = async action => { actions.push(action); return { ok: false, cancelled: true }; };
  BK.native.setSetting = () => assert.fail('unauthenticated settings write');
  BK.util.h = () => ({ append: noop, appendChild: noop });
  Object.assign(BK.ui, {
    list: noop, section: noop, icon: noop, field: () => ({ value: () => '' }), checkbox: () => ({ checked: () => false }),
    toggle(o) {
      const input = { checked: o.checked };
      controls[BK.t(o.label)] = o.onChange;
      return { input, el: {}, checked: () => input.checked };
    }
  });
  load('views/mods');
  BK.router.match('#/mods').route.def.render(BK.util.h());
  controls.AppLock(false);
  controls['Mod safe mode'](true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(actions, ['disable', 'pause']);
  assert.equal(BK.mod('appLock'), true);
  assert.equal(BK.setting('mod.safeMode', false), false);
});

function renderDay(now, { classic = false, mods = [], hour = { Start: 535, Duration: 45 }, atoms, setup = noop } = {}) {
  const { BK, load } = app(now);
  BK.uiStyle.current = () => classic ? 'classic' : 'modern';
  for (const id of mods) BK.settings['mod.' + id] = true;
  BK.profile.name = 'Private student';
  const node = (tag, attrs, ...children) => ({ ...attrs, tag, children, hidden: false, style: {},
    append(...items) { children.push(...items); }, appendChild(item) { children.push(item); }, contains: () => false,
    replaceChildren(...items) { children.splice(0, children.length, ...items); },
    set textContent(value) { children.length = 0; if (value) children.push(value); } });
  const find = (el, cls) => el && (el.class === cls ? el : el.children?.flat().map(x => find(x, cls)).find(Boolean));
  BK.util.h = node;
  BK.ui.iconButton = noop;
  BK.ui.icon = noop;
  BK.ui.tileGrid = () => node('div');
  BK.ui.swipe = noop;
  BK.ui.button = o => node('button', { class: 'btn', label: o.label });
  BK.sanitize = { toText: s => s };
  BK.ui.tag = label => node('span', { class: 'tag' }, BK.t(label));
  BK.api.peek = async () => null;
  load('views/mods');
  BK.load = (spec, render) => render({ Hours: [{ Id: 4, ...hour }],
    Rooms: [{ Id: 'R', Abbrev: '107' }], Subjects: [{ Id: 'M', Name: 'Matematika' }],
    Days: [ { Date: '2026-09-29', Atoms: atoms || [
      { HourId: 4, Change: { ChangeType: 'Canceled' } }, { HourId: 4, SubjectId: 'M', RoomId: 'R' }] },
    { Date: '2026-09-30', DayDescription: 'Volno', DayType: 'Holiday' },
    { Date: '2026-10-01', Atoms: [{ HourId: 4, SubjectId: 'M' }] } ] });
  setup(BK);
  const draw = BK.load;
  BK.load = (...args) => ({ saved: Promise.resolve(draw(...args)) });
  let render;
  BK.route = (_, def) => { render = def.render; };
  load('views/home');
  const root = node('main');
  render(root);
  return Object.assign(cls => find(root, cls), { root, again() { const el = node('main'); render(el); return cls => find(el, cls); } });
}

test('the next lesson skips cancellations and preserves the original overlapping atom index', () => {
  const find = renderDay('2026-09-29T08:45:00');
  assert.equal(find('db-next').href, '#/rozvrh?date=2026-09-29&hour=4&atom=1');
  assert.equal(find('db-subject').children[1].children[0], '107');
  assert.equal(find('db-when').children[1].children[0], 'In 10 min');
  const button = find('db-days').children[2];
  button.onclick({ currentTarget: { dataset: { date: button['data-date'] } } });
  assert.equal(find('db-next'), undefined);
  assert.equal(find('db-empty').children[0], 'Volno');
});

test('Today names a planned test, the substitute and the end of school', () => {
  const atoms = [
    { HourId: 1, Start: 535, Duration: 45, SubjectId: 'M', PlannedClasification: { Description: 'rovnice' } },
    { HourId: 2, Start: 600, Duration: 45, SubjectId: 'M', TeacherId: 'T', Change: { ChangeType: 'Substitution', Description: 'Zastupuje' } },
    { HourId: 3, Start: 655, Duration: 45, SubjectId: 'M', Change: { ChangeType: 'Canceled' }, PlannedClasification: { Description: 'nic' } }];
  const setup = BK => {
    const load = BK.load;
    BK.load = (spec, render) => load(spec, tt => render({ ...tt, Teachers: [{ Id: 'T', Name: 'Jan Novák' }] }));
  };
  const find = renderDay('2026-09-29T08:45:00', { atoms, setup });
  assert.equal(find('db-test').children[0], 'Písemka: rovnice');
  const text = x => typeof x === 'string' ? x : (x?.children || []).flat().map(text).join('');
  assert.equal(text(find('db-row').children[1].children[1]), 'Substitution · Zastupuje · Jan Novák');
  assert.equal(find('db-finish'), undefined);
  assert.equal(text(find('db-row db-finish')), '10:45End of school');
  assert.equal(renderDay('2026-09-29T10:10:00', { atoms, setup })('db-row db-finish'), undefined);
  assert.equal(renderDay('2026-09-29T08:45:00', { atoms, setup, mods: ['privacy'] })('db-test'), undefined);
});

test('a jump to the next school day says how far away it is', () => {
  assert.equal(renderDay('2026-09-29T17:00:00')('db-when').children[1].children[0], 'In 2 days');
});

test('without a saved week Today draws the regular one, but only for a single cycle and no answer', async () => {
  const permanent = { Hours: [{ Id: 4, Start: 535, Duration: 45 }], Subjects: [{ Id: 'M', Name: 'Matematika' }], Days: [{ DayOfWeek: 2, Atoms: [{ HourId: 4, SubjectId: 'M' }] }] };
  let t;
  const open = async (data, err) => {
    const find = renderDay('2026-09-29T08:45:00', { setup(BK) {
      t = BK.t;
      BK.api.peek = async (method, path) => path === BK.Q.permanent.path && data ? { data } : null;
      BK.load = (spec, render, opts) => opts.error(err, false);
    } });
    await new Promise(setImmediate);
    return find;
  };
  const regular = await open(permanent, { offline: true });
  assert.equal(regular('db-note').children[0], t('Stálý rozvrh. Změny a volné dny nejsou známé.'));
  assert.match(regular('db-next').href, /2026-09-29/);
  const cycles = await open({ ...permanent, Cycles: [{ Id: 1 }, { Id: 2 }] }, { offline: true });
  assert.equal(cycles('db-next'), undefined);
  assert.equal(cycles('home-missing').children.map(b => b.label).join(), 'Obnovit data,Otevřít stálý rozvrh');
  const failed = await open(permanent, { status: 500 });
  assert.equal(failed('db-note'), undefined);
  assert.equal(failed('home-missing').children.filter(Boolean).length, 1);
});

test('the next visit to Today starts with the timetable already drawn', () => {
  const find = renderDay('2026-09-29T08:45:00', { setup(BK) {
    const load = BK.load;
    let calls = 0;
    BK.updateBadges = noop;
    BK.load = (spec, render) => { if (++calls <= 2) load(spec, render); };
  } });
  assert.ok(find('db-next'));
  assert.ok(find.again()('db-next'));
});

test('the first visit to Today stays hidden until the saved copies are drawn', async () => {
  const reads = [];
  const find = renderDay('2026-09-29T08:45:00', { setup(BK) {
    const load = BK.load;
    BK.load = (spec, render) => new Promise(done => reads.push(() => done(load(spec, render))));
  } });
  await new Promise(setImmediate);
  assert.equal(find.root.style.visibility, 'hidden');
  reads[0]();
  await new Promise(setImmediate);
  assert.equal(find.root.style.visibility, 'hidden');
  reads.slice(1).forEach(read => read());
  await new Promise(setImmediate);
  assert.equal(find.root.style.visibility, '');
  assert.ok(find('db-next'));
});

test('a task finished on Homework is gone from the first frame of Today', async () => {
  let app;
  const list = Finished => ({ Homeworks: [{ ID: 'h', DateEnd: '2026-09-30', Finished, Subject: { Name: 'Matematika' } }] });
  const find = renderDay('2026-09-29T08:45:00', { setup(BK) {
    app = BK;
    let calls = 0;
    BK.themes.family = () => 'daybook';
    BK.dashboardModules = () => [{ id: 'homework' }];
    BK.updateBadges = noop;
    BK.komens = { waiting: () => 0 };
    BK.load = (spec, render) => { if (++calls <= 3) render(spec.path === BK.Q.homeworks().path ? list(false) : {}); };
    BK.api.peek = async (method, path) => path === BK.Q.homeworks().path ? { data: list(true) } : null;
  } });
  assert.ok(find('db-recent'));
  app.events.emit('setting', { key: 'homework.pending.alice' });
  await new Promise(setImmediate);
  assert.equal(find.again()('db-recent'), undefined);
});

test('home shows lesson progress in either layout and hides the link in safe mode', () => {
  const now = '2026-09-29T09:10:00';
  for (const classic of [false, true]) {
    const link = renderDay(now, { classic, mods: ['schoolProgress'] })('hd-school');
    assert.equal(link.href, '#/mods/schoolProgress');
    assert.equal(link.children[1], '33% · 15 of 45 min elapsed');
    assert.equal(renderDay(now, { classic, mods: ['schoolProgress', 'safeMode'] })('hd-school'), undefined);
  }
});

test('a weekend missing from a loaded week means no lessons, not a failed timetable', () => {
  assert.equal(renderDay('2026-10-03T09:00:00', { mods: ['schoolProgress'] })('hd-school').children[1], 'No lessons');
});

test('a school week without weekend atoms still allows browsing Saturday and returning to the live lesson', () => {
  const find = renderDay('2026-09-29T09:10:00');
  const pick = i => {
    const button = find('db-days').children[i];
    button.onclick({ currentTarget: { dataset: { date: button['data-date'] } } });
  };
  pick(5);
  assert.equal(find('db-day-name').datetime, '2026-10-03');
  assert.equal(find('db-empty').children[0], 'No lessons');
  pick(1);
  assert.equal(find('db-next')['data-live'], 'true');
  assert.equal(find('db-progress').max, 45);
  assert.equal(find('db-progress').value, 15);
});

test('a named cancellation spans consecutive periods without canceling the event itself', () => {
  const change = { ChangeType: 'Canceled', TypeName: 'Exkurze', Description: 'Exkurze: Planetárium Praha' };
  const atoms = [5, 6, 7].map((HourId, i) => ({ HourId, Start: 600 + 55 * i, Duration: 45, Change: change }));
  const find = renderDay('2026-09-29T11:10:00', { atoms });
  const row = find('db-row');
  assert.equal(row.children[0]['aria-label'], '10:00 – 12:35');
  assert.equal(row.children[1].children[0].children[0], 'Exkurze');
  assert.equal(row.children[1].children[1].children[0], 'No regular class · Planetárium Praha');
  assert.equal(find('db-next'), undefined);
  const masked = renderDay('2026-09-29T11:10:00', { atoms, mods: ['privacy'] });
  assert.equal(masked('db-row').children[1].children[1].children[0], 'No regular class');
  const classic = renderDay('2026-09-29T11:10:00', { atoms, classic: true });
  assert.equal(classic('hd-num').children[0], '5–7');
  assert.equal(classic('hd-meta ch').children[0], 'Planetárium Praha');
});

test('a room change names the new room only once and keeps real cancellations struck out', () => {
  const atoms = [
    { HourId: 4, SubjectId: 'M', RoomId: 'R', Change: { ChangeType: 'RoomChanged', Description: 'Změna místnosti: 107' } },
    { HourId: 5, SubjectId: 'M', Start: 600, Change: { ChangeType: 'Canceled' } }
  ];
  const find = renderDay('2026-09-29T09:10:00', { atoms });
  assert.equal(find('db-subject').children[1].children[0], '107');
  assert.equal(find('db-change').children[0], 'Room change');
  assert.equal(find('db-row off').children[1].children[0].children[0], 'Matematika');
});

test('an ongoing lesson ends on the minute and the next day skips a holiday', () => {
  const now = renderDay('2026-09-29T09:39:00');
  assert.equal(now('db-when').children[1].children[0], '1 min left');
  const later = renderDay('2026-09-29T09:40:00');
  assert.match(later('db-next').href, /2026-10-01/);
});

test('stock cards respect a shortened period and mask the account without changing the timetable', () => {
  const hour = { BeginTime: '08:55', EndTime: '09:25' };
  const stock = renderDay('2026-09-29T09:24:00', { classic: true, hour });
  assert.equal(stock('home-name').children[0], 'Private student');
  assert.equal(stock('hd-subj').children[0], 'Matematika');
  const mods = ['countdown', 'roomFirst', 'privacy'];
  const changed = renderDay('2026-09-29T09:24:00', { classic: true, hour, mods });
  assert.equal(changed('home-name').children[0], 'Account 1');
  assert.equal(changed('hd-subj').children[0], '107 · Matematika');
  assert.equal(changed('tag').children[0], '1 min left');
  assert.equal(renderDay('2026-09-29T09:25:00', { classic: true, hour, mods })('tag'), undefined);
  const daybook = renderDay('2026-09-29T09:24:00', { hour, mods });
  assert.equal(daybook('db-subject').children[0].children[0], '107');
});

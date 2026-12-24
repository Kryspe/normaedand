(function () {
  'use strict';
  var BK = window.BK;
  var u = BK.util;
  var h = u.h;
  var ui = BK.ui;
  var t = BK.t;
  var labels = {
    'Uložit vše': ['Save everything now', 'Зберегти все зараз', 'Lưu tất cả ngay'],
    'Uloženo {n} z {m}': ['Saved {n} of {m}', 'Збережено {n} з {m}', 'Đã lưu {n}/{m}'],
    'Uloženo v telefonu': ['Saved on this phone', 'Збережено на телефоні', 'Đã lưu trên điện thoại'],
    '{n} z {m} týdnů': ['{n} of {m} weeks', '{n} з {m} тижнів', '{n}/{m} tuần'],
    '{n} z {m} předmětů': ['{n} of {m} subjects', '{n} з {m} предметів', '{n}/{m} môn'],
    'Stálý rozvrh': ['Permanent timetable', 'Постійний розклад', 'Thời khóa biểu cố định'],
    'Témata hodin': ['Lesson topics', 'Теми уроків', 'Chủ đề tiết học'],
    'Zprávy (nejnovější)': ['Messages (latest)', 'Повідомлення (останні)', 'Tin nhắn (mới nhất)'],
    'Potvrzení zpráv': ['Message confirmations', 'Підтвердження повідомлень', 'Xác nhận tin nhắn'],
    'K uložení je potřeba připojení.': ['You need a connection for this.', 'Для цього потрібне з’єднання.', 'Cần có kết nối.']
  };
  Object.keys(labels).forEach(function (key) {
    var a = labels[key];
    if (!BK.I18N_DICT[key]) BK.I18N_DICT[key] = { en: a[0], uk: a[1], vi: a[2] };
  });

  function weeks() {
    var monday = u.mondayOf(new Date());
    return [-4, -3, -2, -1, 0, 1, 2, 3].map(function (n) { return BK.Q.timetable(u.addDays(monday, 7 * n)); });
  }

  function topics(answer) {
    var rows = (answer && answer.data && answer.data.Subjects) || [];
    var ids = rows.map(function (s) { return s && s.SubjectID; }).filter(function (id) { return !u.empty(id); });
    return Array.from(new Set(ids.map(String))).map(BK.Q.subjectThemes);
  }

  function saved(spec) { return BK.api.peek(spec.method, spec.path, spec.body); }

  // The running or last save. It goes on when the person leaves the page.
  var job = null;

  async function save() {
    var session = BK.session;
    var mine = job = { session: session, running: true, done: 0, total: 0, failed: 0 };
    function changed() { if (session === BK.session) BK.events.emit('offlineSave'); }
    changed();
    BK.allowRelogin();
    var extra = BK.user.hasModule('Timetable') ? weeks() : [];
    if (BK.user.hasModule('teaching')) {
      var subjects = await BK.api.fetch(BK.Q.subjects).catch(function () { return saved(BK.Q.subjects); });
      if (session !== BK.session) return;
      extra = extra.concat(topics(subjects));
    }
    var result = await BK.prefetch([], extra, function (done, total) {
      mine.done = done;
      mine.total = total;
      changed();
    });
    var none = []; // what the school does not offer (403, 404)
    if (!result.failed) await Promise.all(extra.map(async function (s) { if (!await saved(s)) none.push(s.path); }));
    if (session !== BK.session) return;
    Object.assign(mine, result, { running: false });
    if (!result.failed) BK.mods.put('offlineSaved', { ts: Date.now(), none: none });
    changed();
  }

  async function savedRow(title, all, count) {
    var none = BK.mods.get('offlineSaved', {}).none || [];
    var specs = all.filter(function (s) { return !none.includes(s.path); });
    if (all.length && !specs.length) return null;
    var found = (await Promise.all(specs.map(saved))).filter(function (r) { return r && r.ts; });
    var full = found.length > 0 && found.length === specs.length;
    var age = u.fmtRel(Math.min.apply(null, found.map(function (r) { return r.ts; })));
    return ui.row({ icon: full ? 'circle-check' : 'alert-circle', iconColor: full ? '--accent' : '--text-3', title: t(title),
      meta: !found.length ? t('Zatím nestaženo') :
        count ? t(count, { n: found.length, m: specs.length }) + ' · ' + age : age.charAt(0).toUpperCase() + age.slice(1) });
  }

  async function savedRows() {
    var user = BK.user, Q = BK.Q, rows = [];
    if (user.hasModule('Timetable')) rows.push(savedRow('Rozvrh', weeks(), '{n} z {m} týdnů'), savedRow('Stálý rozvrh', [Q.permanent]));
    if (user.hasModule('Marks')) rows.push(savedRow('Známky', [Q.marks]));
    if (user.hasRight('Komens', 'ShowReceivedMessages')) rows.push(savedRow('Zprávy (nejnovější)', [Q.komensReceived]));
    if (user.hasModule('Homeworks')) rows.push(savedRow('Domácí úkoly', [Q.homeworks()]));
    if (user.hasModule('Absence')) rows.push(savedRow('Absence', [Q.absence]));
    if (user.hasModule('teaching')) rows.push(savedRow('Témata hodin', topics(await saved(Q.subjects)), '{n} z {m} předmětů'));
    return (await Promise.all(rows)).filter(Boolean);
  }

  async function waitingRows() {
    var komens = BK.komens || {};
    var rows = komens.waitingRows ? komens.waitingRows() : [];
    var flags = komens.waitingFlags ? komens.waitingFlags() : 0;
    if (flags) rows = rows.concat(ui.row({ icon: 'mail', title: t('Potvrzení zpráv'), value: String(flags) }));
    var ticks = BK.homeworkPending(), ids = Object.keys(ticks);
    if (!ids.length) return rows;
    var answer = await saved(BK.Q.homeworks());
    var list = (answer && answer.data && answer.data.Homeworks) || [];
    return rows.concat(ids.map(function (id) {
      var hw = !BK.mod('privacy') && list.find(function (x) { return x && String(x.ID) === id; }) || {};
      var subject = hw.Subject || {};
      var own = (BK.setting('subjects') || {})[subject.Id] || {};
      var text = hw.Content ? BK.sanitize.toText(hw.Content) : '';
      return ui.row({ icon: ticks[id] ? 'square-check' : 'square', title: own.nick || subject.Name || subject.Abbrev || t('Domácí úkol'),
        meta: text.length > 60 ? text.slice(0, 60).trim() + '…' : text, href: '#/ukoly?id=' + u.enc(id) });
    }));
  }

  function render(el) {
    if (!BK.user.data) return ui.waitForUser(el);
    if (BK.profile.oneTime) return void el.append(ui.card(t('Použijte uložený účet.')));
    var closed = false, turn = 0;
    var button = ui.button({ label: 'Uložit vše', size: 'l', block: true, onClick: save });
    var label = button.querySelector('span');
    var status = h('p', { class: 'st-note', role: 'status' });
    var lists = h('div', { class: 'stack' });
    el.append(h('div', { class: 'st-actions col' }, button, status), lists);

    function paint() {
      var mine = job && job.session === BK.session ? job : {};
      var offline = navigator.onLine === false;
      var last = BK.mods.get('offlineSaved', {}).ts;
      button.disabled = !!mine.running || offline;
      button.classList.toggle('busy', !!mine.running);
      label.textContent = mine.running ? mine.total ? mine.done + '/' + mine.total : t('Načítám') : t(mine.failed ? 'Zkusit znovu' : 'Uložit vše');
      // the space keeps the lists from jumping
      status.textContent = mine.running ? '\u00a0' : offline ? t('K uložení je potřeba připojení.') :
        mine.failed ? t('Uloženo {n} z {m}', { n: mine.done, m: mine.total }) : last ? t('Uloženo') + ' ' + u.fmtRel(last) : '\u00a0';
    }

    async function draw() {
      paint();
      var id = ++turn;
      var parts = await Promise.all([waitingRows(), savedRows()]);
      if (closed || id !== turn) return;
      lists.replaceChildren();
      if (parts[0].length) lists.append(ui.section('Čeká na odeslání'), ui.list(parts[0]));
      lists.append(ui.section('Uloženo v telefonu'), ui.list(parts[1].concat(ui.row({ href: '#/mods/offlineVault', icon: 'paperclip',
        title: t('Offline přílohy'), meta: t(BK.mod('offlineVault') ? 'Zapnuto' : 'Vypnuto') }))));
    }

    function progress() { if (job.running) paint(); else draw(); }

    draw();
    BK.events.on('offlineSave', progress);
    BK.events.on('setting', draw);
    BK.events.on('freshness', draw);
    window.addEventListener('online', paint);
    window.addEventListener('offline', paint);
    return function () {
      closed = true;
      BK.events.off('offlineSave', progress);
      BK.events.off('setting', draw);
      BK.events.off('freshness', draw);
      window.removeEventListener('online', paint);
      window.removeEventListener('offline', paint);
    };
  }

  BK.route('#/offline', { title: 'Offline', cls: 'st offline', subtitle: false, render: render });
})();

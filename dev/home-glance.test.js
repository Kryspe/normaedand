'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const day = v => v ? new Date(String(v).slice(0, 10) + 'T00:00:00') : null;
const BK = {
  I18N_DICT: {}, route() {}, t: k => k, util: { h() {}, parseDay: day, today: () => day('2026-12-22') },
  gradeHidden: (sid, m) => m.Id === 'secret', markLabel: m => m.MarkText, markSubject: s => s.Name,
  absenceThreshold: (d, s) => s.limit ?? d.limit ?? 0
};
vm.runInNewContext(readFileSync(join(__dirname, '../assets/js/views/home.js'), 'utf8'), { window: { BK }, document: {} });
const home = BK.homeData;

test('latest marks are newest first across subjects and never reveal a hidden grade', () => {
  const list = home.latestMarks({ Subjects: [
    { Subject: { Id: 'M', Name: 'Math' }, Marks: [{ Id: 1, MarkDate: '2026-12-01', MarkText: '1' }, { Id: 'secret', MarkDate: '2026-12-20', MarkText: '5' }] },
    { Subject: { Id: 'F', Name: 'Physics' }, Marks: [{ Id: 2, MarkDate: '2026-12-10', MarkText: '2' }, { Id: 3, MarkDate: '2026-11-10', MarkText: '3' }] },
    { Subject: null }
  ] });
  assert.equal(list.map(m => m.text).join(), '?,2,1,3');
  assert.equal(home.latestMarks(null).length, 0);
});

test('homework lists only open items due today or later, soonest first', () => {
  const item = (ID, DateEnd, extra) => ({ ID, DateEnd, ...extra });
  const list = home.openHomework({ Homeworks: [item('late', '2026-12-21'), item('b', '2026-12-24'), item('a', '2026-12-22'),
    item('done', '2026-12-23', { Done: true }), item('finished', '2026-12-23', { Finished: true }), item('undated')] });
  assert.equal(list.map(x => x.ID).join(), 'a,b');
});

test('absence shows the subject closest to its own limit, not just the highest percentage', () => {
  const worst = home.worstAbsence({ limit: 0.3, AbsencesPerSubject: [
    { SubjectName: 'PE', Base: 5, LessonsCount: 20 }, { SubjectName: 'Lab', Base: 2, LessonsCount: 20, limit: 0.08 }, { SubjectName: 'None', Base: 0, LessonsCount: 0 }] });
  assert.equal(worst.subject, 'Lab');
  assert.equal(worst.over, true);
  assert.equal(home.worstAbsence({}), null);
});

test('absence percentage stays hidden unless the school allows it', () => {
  let allowed = false;
  BK.user = { data: { EnabledModules: [] }, hasRight: (module, right) => allowed && module === 'Absence' && right === 'ShowAbsencePercentage' };
  assert.equal(home.absenceHidden(), true);
  allowed = true;
  assert.equal(home.absenceHidden(), false);
});

'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('one date style per language, with the month as a word only in English', () => {
  const context = vm.createContext({ window: { addEventListener() {} }, document: { addEventListener() {} }, console });
  vm.runInContext(readFileSync(join(__dirname, '../assets/js/core.js'), 'utf8'), context);
  const BK = context.window.BK, u = BK.util, at = '2026-12-05T09:05:00';
  BK.lang = 'en';
  assert.equal(u.fmtDate(at), '5 Dec 2026');
  assert.equal(u.fmtDate(at, false), '5 Dec');
  assert.match(u.fmtDay(at), /^Sat,? 5 Dec$/);
  assert.equal(u.fmtDateTime(at), '5 Dec 2026 9:05');
  BK.lang = 'uk';
  assert.equal(u.fmtDateTime(at), '05.12.2026 9:05');
  BK.lang = 'cs';
  assert.equal(u.fmtDate(at), '5. 12. 2026');
  assert.equal(u.fmtDateTime(at), '05.12.2026 | 09:05');
});

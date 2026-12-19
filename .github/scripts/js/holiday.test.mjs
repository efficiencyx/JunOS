// the holiday calendar: ranges that wrap the new year, easter moving
// every year, and the dev override in localStorage
//
// run: node --test .github/scripts/js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
const registry = JSON.parse(readFileSync(new URL('../../../webapp/holidays.json', import.meta.url)));
globalThis.fetch = async () => ({ ok: true, json: async () => registry });

const H = await import('../../../webapp/js/core/holiday.js');
await H.ready;
const on = (y, m, d) => H.holidayOn(registry, new Date(y, m - 1, d))?.id || '';

test('christmas wraps the new year', () => {
  assert.equal(on(2026, 11, 30), '');
  assert.equal(on(2026, 12, 1), 'xmas');
  assert.equal(on(2026, 12, 25), 'xmas');
  assert.equal(on(2027, 1, 6), 'xmas');
  assert.equal(on(2027, 1, 7), '');
});

test('easter moves, the fixed ones do not', () => {
  assert.equal(H.monthDay(H.easter(2026)), '04-05');
  assert.equal(H.monthDay(H.easter(2027)), '03-28');
  assert.equal(H.monthDay(H.easter(2038)), '04-25');
  assert.equal(on(2027, 3, 21), 'easter');
  assert.equal(on(2027, 3, 29), 'easter');
  assert.equal(on(2027, 3, 30), '');
  assert.equal(on(2027, 2, 14), 'valentine');
  assert.equal(on(2027, 10, 31), 'halloween');
  assert.equal(on(2027, 8, 1), 'summer');
});

test('dev override fakes the holiday and the day', () => {
  store.set('jun.holiday', 'xmas@12-25');
  assert.deepEqual(H.activeHoliday(new Date(2027, 6, 1)), { id: 'xmas', day: '12-25' });
  assert.deepEqual(H.holidayFields(), { holiday: 'xmas', today: '12-25' });
  assert.equal(H.holidayOuting(), '');
  assert.ok(H.holidayContent().menu.dinner.length);
  store.set('jun.holiday', 'off');
  assert.equal(H.activeHoliday(new Date(2026, 11, 25)), null);
  assert.deepEqual(H.holidayFields(), {});
  store.delete('jun.holiday');
});

test('every registered holiday has a content module with the same shape', () => {
  store.set('jun.holiday', 'xmas');
  const shape = Object.keys(H.holidayContent()).sort();
  for (const id of Object.keys(registry)) {
    store.set('jun.holiday', id);
    assert.deepEqual(Object.keys(H.holidayContent()).sort(), shape, id);
    assert.equal(typeof H.holidayContent().greetings, 'function', id);
  }
  store.delete('jun.holiday');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, saveSettings, DEFAULTS } from '../js/settings.js';
import { bestEffortStorage } from '../js/storage.js';

const store = (initial) => {
  const data = new Map(initial);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
};

test('settings survive a round trip', () => {
  const s = store();
  saveSettings(s, { ...DEFAULTS, mode: 'a', speedKmh: 18 });
  assert.deepEqual(loadSettings(s), { ...DEFAULTS, mode: 'a', speedKmh: 18 });
});

test('blocked, broken or out-of-range storage falls back to the defaults', () => {
  const blocked = bestEffortStorage(() => { throw new Error('denied'); });
  assert.deepEqual(loadSettings(blocked), DEFAULTS);
  saveSettings(blocked, DEFAULTS);
  assert.deepEqual(loadSettings(store([['cycling-planner', '{oops']])), DEFAULTS);
  assert.deepEqual(loadSettings(store([['cycling-planner', '{"speedKmh":0,"mode":"z","breakMin":"x"}']])), DEFAULTS);
});

test('the defaults are the ones in the spec', () => {
  assert.deepEqual(DEFAULTS, { mode: 'c', speedKmh: 10, intervalMin: 30, maxDetourM: 150, breakMin: 5 });
});

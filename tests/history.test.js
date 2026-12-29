import test from 'node:test';
import assert from 'node:assert/strict';
import { addSearch, loadHistory, saveHistory } from '../js/history.js';
import { DEFAULTS } from '../js/settings.js';
import { bestEffortStorage } from '../js/storage.js';

const place = (name, lon = 103.8) => ({ name, lat: 1.3, lon });
const search = (from, to, settings = {}) => ({ start: place(from, 103.7), end: place(to, 103.9), settings: { ...DEFAULTS, ...settings } });
const store = (text) => {
  let data = text ?? null;
  return { getItem: () => data, setItem: (key, value) => { data = value; } };
};
const trips = (history) => history.map((s) => `${s.start.name}>${s.end.name}`);

test('keeps the last three searches, newest first', () => {
  const history = ['1', '2', '3', '4'].reduce((h, n) => addSearch(h, { ...search('A', n), end: place(n, 103.9 + Number(n) / 100) }), []);
  assert.deepEqual(trips(history), ['A>4', 'A>3', 'A>2']);
});

test('running the same search again moves it to the top instead of listing it twice', () => {
  const [a, b] = [search('A', 'B'), search('A', 'B', { mode: 'a' })];
  assert.deepEqual(addSearch(addSearch(addSearch([], a), b), search('A', 'B')), [a, b]);
});

test('a search with other places or settings is a different search', () => {
  const first = search('A', 'B');
  assert.equal(addSearch([first], search('A', 'B', { speedKmh: 15 })).length, 2);
  assert.equal(addSearch([first], { ...first, end: place('B', 103.95) }).length, 2);
});

test('history survives a round trip', () => {
  const storage = store();
  const history = [search('A', 'B'), search('C', 'D', { mode: 'b' })];
  saveHistory(storage, history);
  assert.deepEqual(loadHistory(storage), history);
});

test('damaged entries are dropped and the good ones stay', () => {
  const good = search('A', 'B');
  const bad = [null, 7, {}, { ...good, start: null }, { ...good, end: { name: 'x', lat: 'y', lon: 1 } }, { ...good, settings: { ...DEFAULTS, speedKmh: 0 } }];
  assert.deepEqual(loadHistory(store(JSON.stringify([...bad, good]))), [good]);
});

test('blocked, broken or missing storage gives an empty history', () => {
  const blocked = bestEffortStorage(() => { throw new Error('denied'); });
  saveHistory(blocked, []);
  for (const storage of [blocked, store(), store('{oops'), store('{"a":1}'), store('null')]) assert.deepEqual(loadHistory(storage), []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteRoute, loadSaved, saveRoute, updateRoute } from '../js/saved.js';
import { planAt, planRide } from '../js/planner.js';
import { createRouter } from '../js/routing.js';
import { DEFAULTS } from '../js/settings.js';
import { bestEffortStorage } from '../js/storage.js';
import { brouterResponse, jsonReply } from './helpers.js';

const MONDAY = Date.parse('2027-01-04T08:00:00+08:00');
const SATURDAY = Date.parse('2027-01-09T17:30:00+08:00');
const start = { name: 'one-north', lat: 1.3, lon: 103.78 };
const end = { name: 'Clementi', lat: 1.3, lon: 103.87 };
const rack = { name: 'Blk 1', lat: 1.3, lon: 103.82, type: 'Yellow Box', racks: 10, sheltered: true };

function browserStorage(items = {}, { full = false } = {}) {
  const target = { ...items };
  const methods = {
    getItem: (key) => (Object.hasOwn(target, key) ? target[key] : null),
    setItem: (key, value) => {
      if (full) throw new Error('QuotaExceededError');
      target[key] = value;
    },
    removeItem: (key) => { delete target[key]; },
  };
  for (const [name, value] of Object.entries(methods)) Object.defineProperty(target, name, { value });
  return target;
}
const guarded = (raw = browserStorage()) => bestEffortStorage(() => raw);

async function plannedRide() {
  const fetch = async (url, { method } = {}) => {
    if (method === 'POST') return jsonReply({ profileid: 'x' });
    const points = new URL(url).searchParams.get('lonlats').split('|').map((p) => p.split(',').map(Number));
    return jsonReply(brouterResponse(points, points.slice(1).map((_, i) => ({ end: i + 1, distance: 10000 / (points.length - 1), tags: 'highway=cycleway' }))));
  };
  const router = createRouter({ fetch, loadProfile: async () => '' });
  const settings = { ...DEFAULTS, intervalMin: 40 };
  return planRide({ start, end, ...settings, departure: MONDAY }, { router, parking: [rack] });
}

test('a saved route starts as new without notes', async () => {
  const storage = guarded();
  const id = saveRoute(storage, await plannedRide(), MONDAY);
  const [saved] = loadSaved(storage);
  assert.deepEqual([saved.id, saved.status, saved.notes, saved.savedAt], [id, 'new', '', MONDAY]);
});

test('a reopened route is the same ride with times from its new departure', async () => {
  const storage = guarded();
  const plan = await plannedRide();
  assert.equal(plan.stops.length, 1);
  saveRoute(storage, plan, MONDAY);
  const again = planAt(loadSaved(storage)[0].trip, SATURDAY);
  const shift = SATURDAY - MONDAY;
  assert.deepEqual(again, {
    ...plan,
    departure: SATURDAY,
    schedule: {
      ...plan.schedule,
      eta: plan.schedule.eta + shift,
      stops: plan.schedule.stops.map((s) => ({ ...s, arrive: s.arrive + shift, depart: s.depart + shift })),
    },
    stops: plan.stops.map((s) => ({ ...s, arrive: s.arrive + shift, depart: s.depart + shift })),
  });
});

test('status and notes change one at a time and leave the other alone', async () => {
  const storage = guarded();
  const id = saveRoute(storage, await plannedRide(), MONDAY);
  assert.equal(updateRoute(storage, id, { status: 'verified' }), true);
  assert.equal(updateRoute(storage, id, { notes: '桥下有台阶' }), true);
  const [saved] = loadSaved(storage);
  assert.deepEqual([saved.status, saved.notes], ['verified', '桥下有台阶']);
});

test('routes are listed newest first, and deleting one keeps the others', async () => {
  const storage = guarded();
  const plan = await plannedRide();
  const [first, second, third] = [1, 2, 3].map((n) => saveRoute(storage, plan, MONDAY + n));
  deleteRoute(storage, second);
  assert.deepEqual(loadSaved(storage).map((s) => s.id), [third, first]);
});

test('a route deleted elsewhere is not brought back by a late edit', async () => {
  const storage = guarded();
  const id = saveRoute(storage, await plannedRide(), MONDAY);
  deleteRoute(storage, id);
  updateRoute(storage, id, { notes: 'late' });
  assert.deepEqual(loadSaved(storage), []);
});

test('saving and editing report failure when storage is full or blocked', async () => {
  const plan = await plannedRide();
  const raw = browserStorage();
  const id = saveRoute(guarded(raw), plan, MONDAY);
  const full = guarded(browserStorage(raw, { full: true }));
  assert.equal(saveRoute(full, plan, MONDAY), null);
  assert.equal(updateRoute(full, id, { notes: 'x' }), false);
  assert.equal(loadSaved(full)[0].notes, '');
  const blocked = bestEffortStorage(() => { throw new Error('denied'); });
  assert.equal(saveRoute(blocked, plan, MONDAY), null);
  assert.equal(loadSaved(blocked), null);
});

test('a trip that starts and ends at the same point can be saved', async () => {
  const storage = guarded();
  const plan = { ...await plannedRide(), stops: [], route: { coords: [[103.78, 1.3]], length: 0, riddenAt: [0], parts: [] } };
  const id = saveRoute(storage, plan, MONDAY);
  assert.deepEqual(loadSaved(storage).map((s) => s.id), [id]);
});

test('damaged routes and other keys are left out, and good routes stay', async () => {
  const raw = browserStorage({ 'cycling-planner': '{"mode":"a"}', 'cycling-planner-history': '[]' });
  const id = saveRoute(guarded(raw), await plannedRide(), MONDAY);
  const key = Object.keys(raw).find((k) => k.includes(id));
  const damage = [
    (s) => { s.status = 'old'; }, (s) => { s.notes = null; }, (s) => { delete s.savedAt; }, (s) => { s.savedAt = 1e20; }, (s) => { delete s.trip; },
    (s) => { s.trip.speedKmh = 0; }, (s) => { s.trip.start = null; }, (s) => { s.trip.route.coords = []; },
    (s) => { s.trip.route.coords[0] = ['x', 1]; }, (s) => { s.trip.route.length = null; }, (s) => { s.trip.route.length = -5; }, (s) => { s.trip.route.parts[0].kind = 'sea'; },
    (s) => { s.trip.route.parts[0].coords = 1; }, (s) => { s.trip.stops[0].along = null; }, (s) => { delete s.trip.stops[0].spot; },
    (s) => { delete s.trip.stops[0].spot.type; }, (s) => { delete s.trip.stops[0].spot.racks; }, (s) => { delete s.trip.stops[0].spot.sheltered; },
  ];
  damage.forEach((spoil, i) => {
    const copy = JSON.parse(raw[key]);
    spoil(copy);
    raw.setItem(key.replace(id, `bad-${i}`), JSON.stringify({ ...copy, id: `bad-${i}` }));
  });
  raw.setItem(key.replace(id, 'cut'), raw[key].slice(0, 100));
  assert.deepEqual(loadSaved(guarded(raw)).map((s) => s.id), [id]);
});

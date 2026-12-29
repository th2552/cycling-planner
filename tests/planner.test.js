import test from 'node:test';
import assert from 'node:assert/strict';
import { planRide } from '../js/planner.js';
import { parseRoute, RouteError } from '../js/routing.js';
import { brouterResponse } from './helpers.js';

const line = (points) => {
  const distance = Math.round((points.at(-1)[0] - points[0][0]) * 111163);
  return parseRoute(brouterResponse(points, [{ end: points.length - 1, distance, tags: 'highway=cycleway' }]));
};
const router = (calls) => ({
  route: async (waypoints) => { calls.push(waypoints); return line(waypoints); },
});
const base = {
  start: { lon: 103.8, lat: 1.3 }, end: { lon: 103.89, lat: 1.3 },
  mode: 'c', speedKmh: 10, intervalMin: 30, maxDetourM: 150, breakMin: 5, departure: Date.UTC(2027, 0, 1),
};
const spot = (lon) => ({ name: `P${lon}`, lon, lat: 1.3, type: 'Racks', racks: 10, sheltered: true });

test('the ride is routed again through the chosen stops and the times add up', async () => {
  const calls = [];
  const plan = await planRide(base, { router: router(calls), parking: [spot(103.84), spot(103.82), spot(103.87)] });
  assert.deepEqual(calls[1], [[103.8, 1.3], [103.84, 1.3], [103.87, 1.3], [103.89, 1.3]]);
  assert.deepEqual(plan.stops.map((s) => s.spot.name), ['P103.84', 'P103.87']);
  assert.ok(Math.abs(plan.schedule.totalMin - (plan.schedule.ridingMin + 10)) < 1e-9);
  assert.ok(plan.stops.every((s) => !s.gapTooLong && s.arrive < s.depart));
});

test('a short ride needs one request and has no stops', async () => {
  const calls = [];
  const plan = await planRide({ ...base, end: { lon: 103.82, lat: 1.3 } }, { router: router(calls), parking: [spot(103.81)] });
  assert.equal(calls.length, 1);
  assert.deepEqual(plan.stops, []);
});

const addingMetresPerStop = (calls, extra) => ({
  route: async (waypoints) => {
    calls.push(waypoints);
    const direct = line(waypoints);
    if (waypoints.length === 2) return direct;
    const longer = direct.length + extra * (waypoints.length - 2);
    return { ...direct, length: longer, riddenAt: direct.riddenAt.map((m) => (m * longer) / direct.length) };
  },
});

test('when the real way to a stop breaks the interval, an earlier stop is chosen', async () => {
  const calls = [];
  const trip = { ...base, end: { lon: 103.86, lat: 1.3 } };
  const plan = await planRide(trip, { router: addingMetresPerStop(calls, 400), parking: [spot(103.8445), spot(103.838)] });
  assert.deepEqual(plan.stops.map((s) => [s.spot.name, s.gapTooLong]), [['P103.838', false]]);
  assert.equal(calls.length, 3);
});

test('when no earlier stop helps, the first choice stays and is flagged', async () => {
  const trip = { ...base, end: { lon: 103.86, lat: 1.3 } };
  const plan = await planRide(trip, { router: addingMetresPerStop([], 400), parking: [spot(103.8445)] });
  assert.deepEqual(plan.stops.map((s) => [s.spot.name, s.gapTooLong]), [['P103.8445', true]]);
});

const M = 1 / 111163;
const rackAt = (m) => ({ ...spot(103.8 + m * M), name: `P${m}` });
const addingMetresPerRack = (extra, calls = []) => ({
  route: async (waypoints) => {
    calls.push(waypoints);
    const direct = line(waypoints);
    let added = 0;
    const riddenAt = direct.riddenAt.map((m, i) => {
      if (i > 0 && i < waypoints.length - 1) added += extra[`P${Math.round((waypoints[i][0] - 103.8) / M)}`] ?? 0;
      return m + added;
    });
    return { ...direct, riddenAt, length: riddenAt.at(-1) };
  },
});
const longRide = (metres) => ({ ...base, end: { lon: 103.8 + metres * M, lat: 1.3 }, intervalMin: 24 });
const chosen = (plan) => plan.stops.map((s) => [s.spot.name, s.gapTooLong]);

test('the second placement never repeats the stop that turned out too far', async () => {
  const plan = await planRide(longRide(9000), { router: addingMetresPerRack({ P3950: 100 }), parking: [3000, 3950, 6900].map(rackAt) });
  assert.deepEqual(chosen(plan), [['P3000', false], ['P6900', false]]);
});

test('an unavoidable gap elsewhere does not stop the other legs from being fixed', async () => {
  const parking = [3000, 3950, 6850, 10650, 20000].map(rackAt);
  const plan = await planRide(longRide(22000), { router: addingMetresPerRack({ P3950: 100 }), parking });
  assert.deepEqual(chosen(plan), [['P3000', false], ['P6850', false], ['P10650', false], ['P20000', true]]);
});

test('a finished plan survives when the improving request fails, but an abort still stops', async () => {
  const failingThird = (error) => {
    const calls = [];
    const inner = addingMetresPerRack({ P3950: 100 }, calls);
    return { route: async (w) => { if (calls.length === 2) throw error; return inner.route(w); } };
  };
  const deps = (error) => ({ router: failingThird(error), parking: [3000, 3950, 6900].map(rackAt) });
  assert.deepEqual(chosen(await planRide(longRide(9000), deps(new RouteError('busy', '')))), [['P3950', true], ['P6900', false]]);
  await assert.rejects(planRide(longRide(9000), deps(new DOMException('stop', 'AbortError'))), { name: 'AbortError' });
});

const cutOff = (unreachable, describe) => ({
  route: async (waypoints) => {
    const i = waypoints.findIndex(([lon]) => unreachable.includes(`P${Math.round((lon - 103.8) / M)}`));
    if (i !== -1) throw describe(i);
    return line(waypoints);
  },
});
const named = (i) => new RouteError('noRoute', '', i);

test('a spot that cannot be reached is replaced by another one', async () => {
  const plan = await planRide(longRide(7000), { router: cutOff(['P3900'], named), parking: [3000, 3900].map(rackAt) });
  assert.deepEqual(chosen(plan), [['P3000', false]]);
});

test('the direct route survives when no stop can be reached or the culprit is unknown', async () => {
  const parking = [3000, 3900].map(rackAt);
  for (const router of [cutOff(['P3000', 'P3900'], named), cutOff(['P3900'], () => new RouteError('noRoute', ''))]) {
    const plan = await planRide(longRide(7000), { router, parking });
    assert.deepEqual(plan.stops, []);
    assert.equal(plan.schedule.finalGapTooLong, true);
  }
});

test('a start or end without a route is still an error', async () => {
  const router = { route: async () => { throw named(0); } };
  await assert.rejects(planRide(longRide(7000), { router, parking: [] }), { code: 'noRoute' });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRoute } from '../js/geo.js';
import { findCandidates, placeStops, matchStopsInRidingOrder, buildSchedule } from '../js/stops.js';

const LAT = 1.3;
const M = 1 / 111194.93;
const lonAt = (m) => 103.8 + (m * M) / Math.cos((LAT * Math.PI) / 180);
const straight = (length, every = 100) => {
  const coords = [];
  for (let m = 0; m <= length; m += every) coords.push([lonAt(m), LAT]);
  return makeRoute(coords, length);
};
const spot = (along, offset = 0, extra = {}) => ({
  name: `P${along}`, lat: LAT + offset * M, lon: lonAt(along), type: 'Racks', racks: 10, sheltered: false, ...extra,
});
const at = (along, extra = {}) => ({ along, detour: 0, spot: spot(along, 0, extra) });
const alongs = (plan) => plan.stops.map((s) => s.along);

test('a parking spot counts only when it is within the detour distance', () => {
  const found = findCandidates(straight(2000), [spot(500, 149), spot(900, 151)], 150);
  assert.equal(found.length, 1);
  assert.ok(Math.abs(found[0].along - 500) < 1);
  assert.ok(Math.abs(found[0].detour - 149) < 1);
});

test('a spot beside both legs of an out-and-back route is offered once per pass', () => {
  const out = straight(2000).coords;
  const back = [...out].reverse().slice(1);
  const found = findCandidates(makeRoute([...out, ...back], 4000), [spot(500, 20)], 150);
  assert.deepEqual(found.map((c) => Math.round(c.along)), [500, 3500]);
});

test('no stops when the whole ride fits in one interval', () => {
  assert.deepEqual(placeStops(5000, 5000, [at(3000)]), { stops: [], finalGapTooLong: false });
});

test('picks the latest spot before the interval is used up', () => {
  assert.deepEqual(alongs(placeStops(9000, 5000, [at(2600), at(4000), at(4700), at(5200)])), [4700]);
});

test('ignores a spot in the first half of the interval and flags the later one', () => {
  const plan = placeStops(9000, 5000, [at(1000), at(5600)]);
  assert.deepEqual(alongs(plan), [5600]);
  assert.equal(plan.stops[0].gapTooLong, true);
});

test('counts the ride to and from the spot against the interval', () => {
  const far = { ...at(4950), detour: 100 };
  assert.deepEqual(alongs(placeStops(9000, 5000, [at(4500), far])), [4500]);
});

test('spots at the same place prefer more racks, then shelter', () => {
  const pick = (...c) => placeStops(9000, 5000, c).stops[0].spot;
  assert.equal(pick(at(4700, { racks: 30, name: 'big' }), at(4700, { racks: 5 })).name, 'big');
  assert.equal(pick(at(4700), at(4700, { sheltered: true, name: 'dry' })).name, 'dry');
});

test('reports a final leg that is too long when there is no parking at all', () => {
  assert.deepEqual(placeStops(9000, 5000, []), { stops: [], finalGapTooLong: true });
});

test('stops are located in riding order on a route that passes the same place twice', () => {
  const out = straight(2000).coords;
  const route = makeRoute([...out, ...[...out].reverse().slice(1)], 4000);
  assert.deepEqual(matchStopsInRidingOrder(route, [spot(1500), spot(500)]).map(Math.round), [1500, 3500]);
});

test('total time is riding time plus a break per stop, and long legs are flagged from the final route', () => {
  const s = buildSchedule({
    length: 10000, stopAlongs: [4000, 9500], speedKmh: 10, breakMin: 5, intervalMin: 30, departure: Date.UTC(2027, 0, 1),
  });
  assert.equal(s.ridingMin, 60);
  assert.equal(s.totalMin, 70);
  assert.equal(s.eta, Date.UTC(2027, 0, 1, 1, 10));
  assert.deepEqual(s.stops.map((x) => [x.arrive, x.depart]), [
    [Date.UTC(2027, 0, 1, 0, 24), Date.UTC(2027, 0, 1, 0, 29)],
    [Date.UTC(2027, 0, 1, 1, 2), Date.UTC(2027, 0, 1, 1, 7)],
  ]);
  assert.deepEqual(s.stops.map((x) => x.gapTooLong), [false, true]);
  assert.equal(s.finalGapTooLong, false);
});

test('an early spot is used when it brings the destination within reach', () => {
  const plan = placeStops(7000, 5000, [at(1000), at(2400), at(5600)]);
  assert.deepEqual(alongs(plan), [2400]);
  assert.equal(plan.stops[0].gapTooLong, false);
  assert.equal(plan.finalGapTooLong, false);
});

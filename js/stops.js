import { distance, nearestOnSegment } from './geo.js';

const EARLIEST_SHARE = 0.5;
const SAME_PLACE_M = 30;
const DEG_PER_M = 1 / 110000;

export function findCandidates(route, spots, maxDetour) {
  const lons = route.coords.map((c) => c[0]);
  const lats = route.coords.map((c) => c[1]);
  const pad = maxDetour * DEG_PER_M * 1.01;
  const west = Math.min(...lons) - pad;
  const east = Math.max(...lons) + pad;
  const south = Math.min(...lats) - pad;
  const north = Math.max(...lats) + pad;

  const found = [];
  for (const spot of spots) {
    if (spot.lon < west || spot.lon > east || spot.lat < south || spot.lat > north) continue;
    let best = null;
    for (let i = 1; i < route.coords.length; i++) {
      const { t, dist } = nearestOnSegment(spot.lon, spot.lat, route.coords[i - 1], route.coords[i]);
      if (dist > maxDetour) {
        if (best) found.push(best);
        best = null;
      } else if (!best || dist < best.detour) {
        best = { spot, detour: dist, along: route.riddenAt[i - 1] + t * (route.riddenAt[i] - route.riddenAt[i - 1]) };
      }
    }
    if (best) found.push(best);
  }
  return found;
}

const better = (a, b) =>
  b.spot.racks - a.spot.racks || Number(b.spot.sheltered) - Number(a.spot.sheltered) || b.along - a.along;

export function placeStops(length, metresPerInterval, candidates) {
  const stops = [];
  let from = { along: 0, detour: 0 };
  const legWithDetours = (c) => from.detour + (c.along - from.along) + c.detour;
  while (legWithDetours({ along: length, detour: 0 }) > metresPerInterval) {
    const ahead = candidates.filter((c) => c.along > from.along && c.along < length);
    const inTime = ahead.filter((c) => legWithDetours(c) <= metresPerInterval && legWithDetours(c) >= metresPerInterval * EARLIEST_SHARE);
    const early = ahead.filter((c) => legWithDetours(c) < metresPerInterval * EARLIEST_SHARE);
    const reachingTheEnd = early.filter((c) => c.detour + length - c.along <= metresPerInterval);
    const useful = inTime.length > 0 ? inTime : reachingTheEnd;
    let next;
    if (useful.length > 0) {
      const latest = Math.max(...useful.map((c) => c.along));
      next = useful.filter((c) => c.along >= latest - SAME_PLACE_M).sort(better)[0];
    } else {
      next = ahead.filter((c) => legWithDetours(c) > metresPerInterval).sort((a, b) => legWithDetours(a) - legWithDetours(b))[0];
    }
    if (!next) return { stops, finalGapTooLong: true };
    stops.push({ ...next, gapTooLong: useful.length === 0 });
    from = next;
  }
  return { stops, finalGapTooLong: false };
}

export function matchStopsInRidingOrder(route, spots) {
  const n = route.coords.length;
  let cost = new Array(n).fill(0);
  const choice = [];
  for (const spot of spots) {
    const next = new Array(n);
    const from = new Array(n);
    let bestPrev = 0;
    for (let i = 0; i < n; i++) {
      if (cost[i] < cost[bestPrev]) bestPrev = i;
      next[i] = cost[bestPrev] + distance(spot.lon, spot.lat, ...route.coords[i]);
      from[i] = bestPrev;
    }
    choice.push(from);
    cost = next;
  }
  let i = cost.indexOf(Math.min(...cost));
  const alongs = [];
  for (let s = spots.length - 1; s >= 0; s--) {
    alongs[s] = route.riddenAt[i];
    i = choice[s][i];
  }
  return alongs;
}

export function buildSchedule({ length, stopAlongs, speedKmh, breakMin, intervalMin, departure }) {
  const minutes = (m) => (m / 1000 / speedKmh) * 60;
  const later = (min) => departure + Math.round(min * 60000);
  const tooLong = (gapM) => minutes(gapM) > intervalMin + 1e-6;
  let prev = 0;
  const stops = stopAlongs.map((along, i) => {
    const arriveMin = minutes(along) + i * breakMin;
    const stop = {
      along, arrive: later(arriveMin), depart: later(arriveMin + breakMin), gapTooLong: tooLong(along - prev),
    };
    prev = along;
    return stop;
  });
  const ridingMin = minutes(length);
  const totalMin = ridingMin + stopAlongs.length * breakMin;
  return { ridingMin, totalMin, eta: later(totalMin), stops, finalGapTooLong: tooLong(length - prev) };
}

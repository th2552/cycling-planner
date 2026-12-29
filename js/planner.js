import { buildSchedule, findCandidates, matchStopsInRidingOrder, placeStops } from './stops.js';
import { makeRoute } from './geo.js';
import { breakdown } from './routing.js';

const REACHABILITY_ATTEMPTS = 5;

const at = ({ lon, lat }) => [lon, lat];
const warnings = ({ schedule }) => schedule.stops.filter((s) => s.gapTooLong).length + Number(schedule.finalGapTooLong);

function timetable({ route, stops, speedKmh, breakMin, intervalMin }, departure) {
  const schedule = buildSchedule({ length: route.length, stopAlongs: stops.map((s) => s.along), speedKmh, breakMin, intervalMin, departure });
  return { departure, schedule, stops: stops.map((stop, i) => ({ ...stop, ...schedule.stops[i] })) };
}

export function planAt(trip, departure) {
  const route = { ...makeRoute(trip.route.coords, trip.route.length), parts: trip.route.parts };
  return { ...trip, route, ...timetable(trip, departure), surface: breakdown(route) };
}

function straightLineLegs(placed, baseLength) {
  const points = [{ along: 0, detour: 0 }, ...placed, { along: baseLength, detour: 0 }];
  return points.slice(1).map((to, i) => points[i].detour + to.along - points[i].along + to.detour);
}

function riddenLegs({ schedule, route }) {
  const points = [0, ...schedule.stops.map((s) => s.along), route.length];
  return points.slice(1).map((to, i) => to - points[i]);
}

function largestUnplannedExcess(planned, ridden, metresPerInterval) {
  const excesses = planned.map((leg, i) => (leg <= metresPerInterval && ridden[i] > metresPerInterval ? ridden[i] - leg : 0));
  return Math.max(...excesses);
}

export async function planRide(request, { router, parking, signal }) {
  const { start, end, mode, speedKmh, intervalMin, maxDetourM, departure } = request;
  const base = await router.route([at(start), at(end)], mode, { signal });
  const metresPerInterval = (speedKmh * 1000 * intervalMin) / 60;
  const candidates = findCandidates(base, parking, maxDetourM);
  const place = (reach, usable) => placeStops(base.length, reach, usable);

  async function ride({ stops: chosen }) {
    const spots = chosen.map((s) => s.spot);
    const route = spots.length > 0
      ? await router.route([at(start), ...spots.map(at), at(end)], mode, { signal })
      : base;
    const alongs = matchStopsInRidingOrder(route, spots);
    const stops = chosen.map(({ spot, detour }, i) => ({ spot, detour, along: alongs[i] }));
    return { route, ...timetable({ ...request, route, stops }, departure) };
  }

  async function rideReachableStops() {
    let usable = candidates;
    for (let attempt = 0; attempt < REACHABILITY_ATTEMPTS; attempt++) {
      const placed = place(metresPerInterval, usable);
      try {
        return { placed, usable, best: await ride(placed) };
      } catch (error) {
        if (error.code !== 'noRoute' || placed.stops.length === 0) throw error;
        const unreachable = placed.stops[error.waypoint - 1]?.spot;
        if (!unreachable) break;
        usable = usable.filter((c) => c.spot !== unreachable);
      }
    }
    const none = { stops: [] };
    return { placed: none, usable: [], best: await ride(none) };
  }

  const { placed, usable, ...first } = await rideReachableStops();
  let { best } = first;
  const excess = largestUnplannedExcess(straightLineLegs(placed.stops, base.length), riddenLegs(best), metresPerInterval);
  if (excess > 0 && excess < metresPerInterval) {
    try {
      const second = await ride(place(metresPerInterval - excess, usable));
      if (warnings(second) < warnings(best)) best = second;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
    }
  }
  return { ...request, ...best, surface: breakdown(best.route) };
}

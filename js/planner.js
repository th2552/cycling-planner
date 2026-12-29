import { buildSchedule, findCandidates, locateStops, placeStops } from './stops.js';
import { breakdown } from './routing.js';

const at = ({ lon, lat }) => [lon, lat];
const warnings = ({ schedule }) => schedule.stops.filter((s) => s.gapTooLong).length + Number(schedule.finalGapTooLong);

// Placement measures detours in a straight line, so real legs can come out longer than planned. This is the
// largest such excess among legs that were planned to fit the interval but do not.
function unplannedExcess(placed, ridden, baseLength, metresPerInterval) {
  const planned = [{ along: 0, detour: 0 }, ...placed, { along: baseLength, detour: 0 }];
  const real = [0, ...ridden.schedule.stops.map((s) => s.along), ridden.route.length];
  let excess = 0;
  for (let i = 1; i < planned.length; i++) {
    const plannedLeg = planned[i - 1].detour + planned[i].along - planned[i - 1].along + planned[i].detour;
    const realLeg = real[i] - real[i - 1];
    if (plannedLeg <= metresPerInterval && realLeg > metresPerInterval) excess = Math.max(excess, realLeg - plannedLeg);
  }
  return excess;
}

export async function planRide(request, { router, parking, signal }) {
  const { start, end, mode, speedKmh, intervalMin, maxDetourM, breakMin, departure } = request;
  const base = await router.route([at(start), at(end)], mode, { signal });
  const metresPerInterval = (speedKmh * 1000 * intervalMin) / 60;
  const candidates = findCandidates(base, parking, maxDetourM);
  const place = (reach) => placeStops(base.length, reach, candidates);

  async function ride({ stops: chosen }) {
    const spots = chosen.map((s) => s.spot);
    const route = spots.length > 0
      ? await router.route([at(start), ...spots.map(at), at(end)], mode, { signal })
      : base;
    const schedule = buildSchedule({
      length: route.length, stopAlongs: locateStops(route, spots), speedKmh, breakMin, intervalMin, departure,
    });
    return { route, schedule, stops: schedule.stops.map((times, i) => ({ ...times, spot: spots[i], detour: chosen[i].detour })) };
  }

  const placed = place(metresPerInterval);
  let best = await ride(placed);
  const excess = unplannedExcess(placed.stops, best, base.length, metresPerInterval);
  if (excess > 0 && excess < metresPerInterval) {
    try {
      const second = await ride(place(metresPerInterval - excess));
      if (warnings(second) < warnings(best)) best = second;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
    }
  }
  return { ...request, ...best, surface: breakdown(best.route) };
}

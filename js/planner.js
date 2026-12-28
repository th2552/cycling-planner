import { buildSchedule, findCandidates, locateStops, placeStops } from './stops.js';
import { breakdown } from './routing.js';

const at = ({ lon, lat }) => [lon, lat];
const longLegs = ({ schedule }) => schedule.stops.filter((s) => s.gapTooLong).length + Number(schedule.finalGapTooLong);

// Placement measures detours in a straight line, so the real legs can come out longer than planned.
const overrun = ({ route, schedule }, step) => {
  const marks = [0, ...schedule.stops.map((s) => s.along), route.length];
  return Math.max(...marks.slice(1).map((m, i) => m - marks[i])) - step;
};

export async function planRide(request, { router, parking, signal }) {
  const { start, end, mode, speedKmh, intervalMin, maxDetourM, breakMin, departure } = request;
  const base = await router.route([at(start), at(end)], mode, { signal });
  const step = (speedKmh * 1000 * intervalMin) / 60;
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

  const placed = place(step);
  let best = await ride(placed);
  const expected = placed.stops.filter((s) => s.gapTooLong).length + Number(placed.finalGapTooLong);
  if (longLegs(best) > expected) {
    const reach = step - overrun(best, step);
    const second = reach > 0 ? await ride(place(reach)) : best;
    if (longLegs(second) < longLegs(best)) best = second;
  }
  return { ...request, ...best, surface: breakdown(best.route) };
}

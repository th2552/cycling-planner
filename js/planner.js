import { buildSchedule, findCandidates, locateStops, placeStops } from './stops.js';
import { breakdown } from './routing.js';

export async function planRide(request, { router, parking, signal }) {
  const { start, end, mode, speedKmh, intervalMin, maxDetourM, breakMin, departure } = request;
  const at = ({ lon, lat }) => [lon, lat];
  const base = await router.route([at(start), at(end)], mode, { signal });
  const step = (speedKmh * 1000 * intervalMin) / 60;
  const chosen = placeStops(base.length, step, findCandidates(base, parking, maxDetourM)).stops;
  const spots = chosen.map((s) => s.spot);
  const route = spots.length > 0
    ? await router.route([at(start), ...spots.map(at), at(end)], mode, { signal })
    : base;
  const schedule = buildSchedule({
    length: route.length, stopAlongs: locateStops(route, spots), speedKmh, breakMin, intervalMin, departure,
  });
  return {
    ...request,
    route,
    schedule,
    surface: breakdown(route),
    stops: schedule.stops.map((times, i) => ({ ...times, spot: spots[i], detour: chosen[i].detour })),
  };
}

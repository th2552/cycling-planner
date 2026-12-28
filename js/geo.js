const EARTH_M = 6371008.8;
const rad = (deg) => (deg * Math.PI) / 180;
const M_PER_DEG = rad(1) * EARTH_M;

export function distance(aLon, aLat, bLon, bLat) {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2
    + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLon - aLon) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(h));
}

// cum[i] is the metres ridden at coords[i], scaled so that the last entry equals the router's own length.
export function makeRoute(coords, length) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + distance(...coords[i - 1], ...coords[i]));
  }
  const measured = cum.at(-1);
  const scale = measured > 0 ? length / measured : 1;
  return { coords, length, cum: [...cum.slice(0, -1).map((m) => m * scale), length] };
}

export function nearestOnSegment(lon, lat, [aLon, aLat], [bLon, bLat]) {
  const kx = M_PER_DEG * Math.cos(rad(lat));
  const ax = (aLon - lon) * kx;
  const ay = (aLat - lat) * M_PER_DEG;
  const dx = (bLon - aLon) * kx;
  const dy = (bLat - aLat) * M_PER_DEG;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
  return { t, dist: Math.hypot(ax + t * dx, ay + t * dy) };
}

export function pointAt(route, along) {
  const i = Math.max(1, route.cum.findIndex((m) => m >= along));
  const [a, b] = [route.coords[i - 1], route.coords[i]];
  const span = route.cum[i] - route.cum[i - 1];
  const t = span === 0 ? 0 : (along - route.cum[i - 1]) / span;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

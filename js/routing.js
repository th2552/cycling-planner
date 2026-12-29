import { makeRoute } from './geo.js';

const SERVER = 'https://brouter.de/brouter';
const ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential']);
const CONNECTORS = new Set(['service', 'living_street']);
const MARKED_CROSSINGS = new Set(['traffic_signals', 'zebra', 'uncontrolled', 'marked']);
const SAME_CROSSING_M = 30;
export const KINDS = ['cycle', 'foot', 'service', 'road', 'steps'];

export class RouteError extends Error {
  constructor(code, detail, waypoint) {
    super(detail);
    this.code = code;
    this.waypoint = waypoint;
  }
}

function unreachableWaypoint(text) {
  const [, end, section] = text.match(/(start|target) island detected for section (\d+)/) ?? [];
  if (end) return Number(section) + (end === 'target' ? 1 : 0);
  const via = text.match(/via(\d+)-position not mapped/);
  return via ? Number(via[1]) : undefined;
}

const parseTags = (text) => Object.fromEntries(text.split(' ').map((pair) => pair.split('=')));

function isMarkedCrossing(nodeTags) {
  const tags = parseTags(nodeTags);
  return tags.highway === 'crossing' && MARKED_CROSSINGS.has(tags.crossing);
}

export function classifyWay(wayTags) {
  const tags = parseTags(wayTags);
  const highway = (tags.highway ?? '').replace(/_link$/, '');
  const crossing = tags.footway === 'crossing' || tags.cycleway === 'crossing';
  if (ROADS.has(highway)) return { kind: 'road', crossing };
  if (CONNECTORS.has(highway)) return { kind: 'service', crossing };
  if (highway === 'steps') return { kind: 'steps', crossing };
  const cycle = highway === 'cycleway' || tags.bicycle === 'designated' || tags.route_bicycle_lcn === 'yes';
  return { kind: cycle ? 'cycle' : 'foot', crossing };
}

export function parseRoute(geojson) {
  const { geometry, properties } = geojson.features[0];
  const coords = geometry.coordinates.map(([lon, lat]) => [lon, lat]);
  const [header, ...rows] = properties.messages;
  const column = Object.fromEntries(header.map((name, i) => [name, i]));
  const parts = [];
  let from = 0;
  for (const row of rows) {
    const lon = Number(row[column.Longitude]) / 1e6;
    const lat = Number(row[column.Latitude]) / 1e6;
    const found = coords.findIndex((c, i) => i >= from && Math.abs(c[0] - lon) < 2e-6 && Math.abs(c[1] - lat) < 2e-6);
    const to = found === -1 ? from : found;
    const way = classifyWay(row[column.WayTags]);
    parts.push({
      ...way,
      endsAtCrossing: way.kind !== 'road' && isMarkedCrossing(row[column.NodeTags]),
      distance: Number(row[column.Distance]),
      coords: coords.slice(from, to + 1),
    });
    from = to;
  }
  return { ...makeRoute(coords, Number(properties['track-length'])), parts };
}

function countCrossings(parts) {
  let ridden = 0;
  let count = 0;
  let lastCrossingEnd = -Infinity;
  let lastNode = -Infinity;
  parts.forEach((part, i) => {
    const start = ridden;
    ridden += part.distance;
    if (part.crossing) {
      if (!parts[i - 1]?.crossing && start - lastNode > SAME_CROSSING_M) count++;
      lastCrossingEnd = ridden;
    } else if (part.endsAtCrossing) {
      if (ridden - lastCrossingEnd > SAME_CROSSING_M) count++;
      lastCrossingEnd = ridden;
      lastNode = ridden;
    }
  });
  return count;
}

export function breakdown({ parts }) {
  const metres = Object.fromEntries(KINDS.map((k) => [k, 0]));
  let total = 0;
  for (const part of parts) {
    metres[part.kind] += part.distance;
    total += part.distance;
  }
  return { shares: Object.fromEntries(KINDS.map((k) => [k, total ? metres[k] / total : 0])), crossings: countCrossings(parts) };
}

// brouter.de drops requests when all its threads are taken, and answers 500 for a profile it no longer has.
const failureOf = (text) => {
  if (/watchdog/.test(text)) return 'busy';
  return /island|not mapped|no track found/i.test(text) ? 'noRoute' : 'server';
};

export function createRouter({ fetch, loadProfile, retryDelayMs = 2000 }) {
  const profileIds = new Map();

  async function overNetwork(load) {
    try {
      return await load();
    } catch (error) {
      if (error.name === 'AbortError' || error instanceof RouteError) throw error;
      throw new RouteError('offline', error.message);
    }
  }

  const request = (url, options) => overNetwork(async () => {
    const response = await fetch(url, options);
    return { ok: response.ok, text: await response.text() };
  });

  async function upload(mode, signal) {
    const body = await overNetwork(() => loadProfile(mode));
    const { ok, text } = await request(`${SERVER}/profile`, { method: 'POST', body, signal });
    if (!ok) throw new RouteError('server', text);
    const { profileid, error } = JSON.parse(text);
    if (error || !profileid) throw new RouteError('server', error ?? text);
    profileIds.set(mode, profileid);
  }

  async function route(waypoints, mode, { signal, retries = 3 } = {}) {
    if (!profileIds.has(mode)) await upload(mode, signal);
    const query = new URLSearchParams({
      lonlats: waypoints.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|'),
      profile: profileIds.get(mode),
      alternativeidx: '0',
      format: 'geojson',
    });
    const { ok, text } = await request(`${SERVER}?${query}`, { signal });
    if (ok) return parseRoute(JSON.parse(text));
    const code = failureOf(text);
    if (code === 'noRoute' || retries === 0) throw new RouteError(code, text, unreachableWaypoint(text));
    if (code === 'server') profileIds.delete(mode);
    await new Promise((done) => setTimeout(done, retryDelayMs));
    return route(waypoints, mode, { signal, retries: retries - 1 });
  }

  return { route };
}

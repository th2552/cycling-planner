import { makeRoute } from './geo.js';

const SERVER = 'https://brouter.de/brouter';
const ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential']);
const CONNECTORS = new Set(['service', 'living_street']);
export const KINDS = ['cycle', 'foot', 'service', 'road', 'steps'];

export class RouteError extends Error {
  constructor(code, detail) {
    super(detail);
    this.code = code;
  }
}

export function classifyWay(wayTags) {
  const tags = Object.fromEntries(wayTags.split(' ').map((pair) => pair.split('=')));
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
    parts.push({
      ...classifyWay(row[column.WayTags]),
      distance: Number(row[column.Distance]),
      coords: coords.slice(from, to + 1),
    });
    from = to;
  }
  return { ...makeRoute(coords, Number(properties['track-length'])), parts };
}

export function breakdown({ parts }) {
  const metres = Object.fromEntries(KINDS.map((k) => [k, 0]));
  let total = 0;
  let crossings = 0;
  parts.forEach((part, i) => {
    metres[part.kind] += part.distance;
    total += part.distance;
    if (part.crossing && !parts[i - 1]?.crossing) crossings++;
  });
  return { shares: Object.fromEntries(KINDS.map((k) => [k, total ? metres[k] / total : 0])), crossings };
}

// brouter.de drops requests when all its threads are taken, and answers 500 for a profile it no longer has.
const failureOf = (text) => {
  if (/watchdog/.test(text)) return 'busy';
  return /island|not mapped|no track found/i.test(text) ? 'noRoute' : 'server';
};

export function createRouter({ fetch, loadProfile, retryDelayMs = 2000 }) {
  const profileIds = new Map();

  async function request(url, options) {
    let response;
    try {
      response = await fetch(url, options);
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new RouteError('offline', error.message);
    }
    return { ok: response.ok, text: await response.text() };
  }

  async function upload(mode, signal) {
    const { ok, text } = await request(`${SERVER}/profile`, { method: 'POST', body: await loadProfile(mode), signal });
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
    if (code === 'noRoute' || retries === 0) throw new RouteError(code, text);
    if (code === 'server') profileIds.delete(mode);
    await new Promise((done) => setTimeout(done, retryDelayMs));
    return route(waypoints, mode, { signal, retries: retries - 1 });
  }

  return { route };
}

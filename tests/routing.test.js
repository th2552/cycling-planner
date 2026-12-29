import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, breakdown, classifyWay, createRouter, RouteError } from '../js/routing.js';
import { brouterResponse, jsonReply } from './helpers.js';

const points = [[103.8, 1.3], [103.801, 1.3], [103.802, 1.3], [103.803, 1.3]];

test('way tags map to the surface shown to the rider', () => {
  const kinds = {
    'highway=cycleway': 'cycle',
    'highway=footway bicycle=designated': 'cycle',
    'highway=footway route_bicycle_lcn=yes': 'cycle',
    'highway=residential route_bicycle_lcn=yes': 'road',
    'highway=footway footway=crossing': 'foot',
    'highway=path': 'foot',
    'highway=secondary_link': 'road',
    'highway=trunk bicycle=designated': 'road',
    'highway=service': 'service',
    'highway=steps': 'steps',
  };
  for (const [tags, kind] of Object.entries(kinds)) assert.equal(classifyWay(tags).kind, kind, tags);
});

test('the breakdown adds up to the router length and counts separate crossings', () => {
  const route = parseRoute(brouterResponse(points, [
    { end: 1, distance: 100, tags: 'highway=cycleway' },
    { end: 2, distance: 40, tags: 'highway=footway footway=crossing' },
    { end: 3, distance: 60, tags: 'highway=residential' },
  ]));
  assert.equal(classifyWay('highway=cycleway cycleway=crossing').crossing, true);
  assert.equal(route.length, 200);
  assert.deepEqual(route.coords[0], [103.8, 1.3]);
  assert.deepEqual(breakdown(route), { shares: { cycle: 0.5, foot: 0.2, service: 0, road: 0.3, steps: 0 }, crossings: 1 });
});

test('each part of the line carries the surface it runs on', () => {
  const route = parseRoute(brouterResponse(points, [
    { end: 2, distance: 200, tags: 'highway=cycleway' },
    { end: 3, distance: 100, tags: 'highway=service' },
  ]));
  assert.deepEqual(route.parts.map((p) => [p.kind, p.coords.length]), [['cycle', 3], ['service', 2]]);
});

function server({ expireOnce = false } = {}) {
  const calls = { uploads: [], routes: [] };
  let live = 0;
  const fetch = async (url, options = {}) => {
    if (options.method === 'POST') {
      calls.uploads.push(options.body);
      return jsonReply({ profileid: `custom_${++live}` });
    }
    const query = new URL(url).searchParams;
    calls.routes.push(query);
    if (expireOnce && calls.routes.length === 1) return jsonReply('', 500);
    return jsonReply(brouterResponse(points, [{ end: 3, distance: 300, tags: 'highway=cycleway' }]));
  };
  return { fetch, calls };
}
const profiles = { loadProfile: async (mode) => `profile ${mode}` };

test('the custom profile is uploaded once and every waypoint is sent in order', async () => {
  const { fetch, calls } = server();
  const router = createRouter({ fetch, ...profiles });
  await router.route([[103.8, 1.3], [103.81, 1.31]], 'c');
  await router.route([[103.8, 1.3], [103.805, 1.305], [103.81, 1.31]], 'c');
  assert.deepEqual(calls.uploads, ['profile c']);
  assert.equal(calls.routes[1].get('lonlats'), '103.800000,1.300000|103.805000,1.305000|103.810000,1.310000');
  assert.equal(calls.routes[1].get('profile'), 'custom_1');
});

test('a profile the server has forgotten is uploaded again', async () => {
  const { fetch, calls } = server({ expireOnce: true });
  const route = await createRouter({ fetch, ...profiles, retryDelayMs: 0 }).route([[103.8, 1.3], [103.81, 1.31]], 'b');
  assert.equal(route.length, 300);
  assert.equal(calls.uploads.length, 2);
  assert.equal(calls.routes[1].get('profile'), 'custom_2');
});

test('a request the busy server dropped is sent again with the same profile', async () => {
  let asked = 0;
  const { fetch, calls } = server();
  const busyOnce = (url, options) => (!options.method && asked++ === 0
    ? jsonReply('operation killed by thread-priority-watchdog after 0 seconds', 400) : fetch(url, options));
  const route = await createRouter({ fetch: busyOnce, ...profiles, retryDelayMs: 0 }).route([[103.8, 1.3], [103.81, 1.31]], 'a');
  assert.equal(route.length, 300);
  assert.equal(calls.uploads.length, 1);
});

test('router failures are told apart', async () => {
  const failing = (reply) => createRouter({
    retryDelayMs: 0,
    ...profiles,
    fetch: async (url, o) => (o?.method === 'POST' ? jsonReply({ profileid: 'custom_1' }) : reply()),
  }).route([[103.8, 1.3], [103.81, 1.31]], 'c');
  const code = (c) => (e) => e instanceof RouteError && e.code === c;
  await assert.rejects(failing(() => jsonReply('target island detected for section 0', 400)), code('noRoute'));
  await assert.rejects(failing(() => jsonReply('to-position not mapped in existing datafile', 400)), code('noRoute'));
  await assert.rejects(failing(() => { throw new TypeError('failed to fetch'); }), code('offline'));
  await assert.rejects(failing(() => jsonReply('oops', 500)), code('server'));
  await assert.rejects(failing(() => jsonReply('killed by thread-priority-watchdog', 400)), code('busy'));
});

test('an abort is passed through, not reported as a network problem', async () => {
  const router = createRouter({ ...profiles, fetch: async () => { throw new DOMException('stop', 'AbortError'); } });
  await assert.rejects(router.route([[103.8, 1.3], [103.81, 1.31]], 'c'), { name: 'AbortError' });
});

test('a rejected profile is reported as a server problem', async () => {
  const router = createRouter({ ...profiles, fetch: async () => jsonReply({ profileid: 'custom_1', error: 'Profile error: x' }) });
  await assert.rejects(router.route([[103.8, 1.3], [103.81, 1.31]], 'c'), (e) => e.code === 'server');
});

test('signalled and zebra crossings mapped only as a point are counted once each', () => {
  const signal = 'highway=crossing crossing=traffic_signals';
  const crossings = (...segments) => breakdown(parseRoute(brouterResponse(
    Array.from({ length: segments.length + 1 }, (_, i) => [103.8 + i / 1000, 1.3]),
    segments.map(([distance, tags, nodeTags], i) => ({ end: i + 1, distance, tags, nodeTags })),
  ))).crossings;
  assert.equal(crossings([200, 'highway=cycleway', signal], [100, 'highway=cycleway', 'highway=crossing crossing=zebra'], [50, 'highway=cycleway']), 2);
  assert.equal(crossings([200, 'highway=cycleway', signal], [8, 'highway=cycleway', signal], [50, 'highway=cycleway']), 1, 'two carriageways of one road');
  assert.equal(crossings([200, 'highway=cycleway', signal], [8, 'highway=footway footway=crossing'], [50, 'highway=cycleway']), 1, 'point and way of one crossing');
  assert.equal(crossings([200, 'highway=cycleway', 'highway=crossing crossing=unmarked'], [50, 'highway=cycleway']), 0, 'a driveway');
  assert.equal(crossings([200, 'highway=residential', signal], [50, 'highway=residential']), 0, 'riding along the road past a crossing');
});

test('a profile that cannot be fetched is reported as a connection problem', async () => {
  const router = createRouter({ fetch: async () => jsonReply({}), loadProfile: async () => { throw new TypeError('failed to fetch'); } });
  await assert.rejects(router.route([[103.8, 1.3], [103.81, 1.31]], 'c'), (e) => e.code === 'offline');
});

test('a route failure names the waypoint that cannot be reached', async () => {
  const failing = (text) => createRouter({
    ...profiles, fetch: async (url, o) => (o?.method === 'POST' ? jsonReply({ profileid: 'x' }) : jsonReply(text, 400)),
  }).route([[103.8, 1.3], [103.81, 1.31]], 'c');
  const waypoint = (n) => (e) => e.code === 'noRoute' && e.waypoint === n;
  await assert.rejects(failing('target island detected for section 5'), waypoint(6));
  await assert.rejects(failing('start island detected for section 2'), waypoint(2));
  await assert.rejects(failing('via3-position not mapped in existing datafile'), waypoint(3));
  await assert.rejects(failing('no track found at pass=0'), waypoint(undefined));
});

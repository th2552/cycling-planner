import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRoute, pointAt } from '../js/geo.js';

test('the point at the full length is the destination, whatever the rounding', () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 2000; n++) {
    const coords = Array.from({ length: 5 }, () => [103.6 + random() * 0.4, 1.2 + random() * 0.25]);
    const route = makeRoute(coords, Math.round(5000 + random() * 20000));
    const [lon, lat] = pointAt(route, route.length);
    assert.ok(Math.abs(lon - coords[4][0]) < 1e-9 && Math.abs(lat - coords[4][1]) < 1e-9, `route ${n}`);
  }
});

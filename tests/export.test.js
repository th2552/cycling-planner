import test from 'node:test';
import assert from 'node:assert/strict';
import { toGpx, toKml, fileName } from '../js/export.js';

const T = Date.parse('2027-01-01T08:24:00+08:00');
const plan = {
  start: { name: 'A & B', lon: 103.8, lat: 1.3 },
  end: { name: 'End', lon: 103.9, lat: 1.31 },
  route: { coords: [[103.8, 1.3], [103.85, 1.305], [103.9, 1.31]] },
  stops: [{ spot: { name: 'Blk <5>', lon: 103.85, lat: 1.305 }, arrive: T }],
};

test('GPX holds start, stops, end and the whole line', () => {
  const gpx = toGpx(plan);
  assert.deepEqual([...gpx.matchAll(/<wpt lat="([^"]+)" lon="([^"]+)"><name>([^<]+)</g)].map((m) => m.slice(1)), [
    ['1.3', '103.8', 'Start: A &amp; B'], ['1.305', '103.85', 'Blk &lt;5&gt; 08:24'], ['1.31', '103.9', 'End: End'],
  ]);
  assert.equal(gpx.match(/<trkpt /g).length, 3);
});

test('KML writes longitude first', () => {
  const kml = toKml(plan);
  assert.match(kml, /<LineString>.*<coordinates>103.8,1.3,0 103.85,1.305,0 103.9,1.31,0<\/coordinates>/s);
  assert.equal(kml.match(/<Point>/g).length, 3);
  assert.match(kml, /Blk &lt;5&gt; 08:24/);
});

test('the file name uses Singapore time', () => {
  assert.equal(fileName(Date.UTC(2026, 11, 31, 16, 5), 'gpx'), 'cycling-route-20270101-0005.gpx');
});

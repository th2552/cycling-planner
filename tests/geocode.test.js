import test from 'node:test';
import assert from 'node:assert/strict';
import { matchStations, searchPlaces } from '../js/geocode.js';
import { jsonReply } from './helpers.js';

const stations = [['Clementi MRT Station', 1.3151, 103.7652], ['One-North MRT Station', 1.2999, 103.7873], ['Orchard MRT Station', 1.304, 103.832]];
const names = (text) => matchStations(stations, text).map((p) => p.name);

test('stations match however the rider types them', () => {
  for (const text of ['one-north mrt', 'One North MRT station', 'mrt one north', 'one n']) {
    assert.deepEqual(names(text), ['One-North MRT Station'], text);
  }
  assert.deepEqual(names('clem'), ['Clementi MRT Station']);
  assert.deepEqual(names('jurong'), []);
});

test('typing only "mrt" does not list every station', () => {
  assert.deepEqual(names('mrt'), []);
});

const feature = (properties, coordinates = [103.76, 1.31]) => ({ properties, geometry: { coordinates } });

test('address search is limited to Singapore and builds readable places', async () => {
  let query;
  const places = await searchPlaces('321 clementi', async (url) => {
    query = new URL(url).searchParams;
    return jsonReply({ features: [
      feature({ name: '321 Clementi', housenumber: '321', street: 'Clementi Avenue 5', postcode: '129905' }),
      feature({ housenumber: '10', street: 'Dover Road' }),
      feature({ name: 'Nusa Sentral', countrycode: 'MY' }),
    ] });
  });
  assert.equal(query.get('q'), '321 clementi');
  assert.match(query.get('bbox'), /^103\.\d+,1\.\d+,104\.\d+,1\.\d+$/);
  assert.deepEqual(places, [
    { name: '321 Clementi', address: '321 Clementi Avenue 5 129905', lat: 1.31, lon: 103.76 },
    { name: '10 Dover Road', address: '10 Dover Road', lat: 1.31, lon: 103.76 },
  ]);
});

test('a dropped connection is tried once more, and a second failure is an error', async () => {
  let calls = 0;
  const flaky = async () => {
    if (++calls === 1) throw new TypeError('reset');
    return jsonReply({ features: [] });
  };
  assert.deepEqual(await searchPlaces('x', flaky), []);
  await assert.rejects(searchPlaces('x', async () => { throw new TypeError('reset'); }));
  await assert.rejects(searchPlaces('x', async () => jsonReply('', 500)));
});

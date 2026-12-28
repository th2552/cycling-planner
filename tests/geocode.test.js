import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPlaces } from '../js/geocode.js';
import { jsonReply } from './helpers.js';

test('search returns named places with coordinates', async () => {
  let asked;
  const places = await searchPlaces('one-north mrt', async (url) => {
    asked = new URL(url).searchParams.get('searchVal');
    return jsonReply({ found: 1, results: [{ SEARCHVAL: 'ONE-NORTH MRT STATION (CC23)', ADDRESS: '9 NORTH BUONA VISTA DRIVE', LATITUDE: '1.2999', LONGITUDE: '103.7873' }] });
  });
  assert.equal(asked, 'one-north mrt');
  assert.deepEqual(places, [{ name: 'ONE-NORTH MRT STATION (CC23)', address: '9 NORTH BUONA VISTA DRIVE', lat: 1.2999, lon: 103.7873 }]);
});

test('an answer without results is an error, not an empty list', async () => {
  await assert.rejects(searchPlaces('x', async () => jsonReply({ error: 'token required' })));
  await assert.rejects(searchPlaces('x', async () => jsonReply('', 500)));
});

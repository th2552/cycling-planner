import test from 'node:test';
import assert from 'node:assert/strict';
import { findPosition } from '../js/locate.js';

const DENIED = { code: 1 };
const UNAVAILABLE = { code: 2 };
const TIMEOUT = { code: 3 };
const at = (accuracy) => ({ coords: { latitude: 1.2996, longitude: 103.7876, accuracy } });

function phone({ precise, coarse }) {
  const asked = [];
  return {
    asked,
    getCurrentPosition(done, fail, { enableHighAccuracy }) {
      asked.push(enableHighAccuracy ? 'precise' : 'coarse');
      const answer = enableHighAccuracy ? precise : coarse;
      if (answer.coords) done(answer);
      else fail(answer);
    },
  };
}

test('a precise position is used as it is', async () => {
  assert.deepEqual(await findPosition(phone({ precise: at(8) })), { status: 'found', lat: 1.2996, lon: 103.7876, roughM: null });
});

for (const [name, error] of [['times out', TIMEOUT], ['has no fix', UNAVAILABLE]]) {
  test(`when GPS ${name}, the network position is used`, async () => {
    const found = await findPosition(phone({ precise: error, coarse: at(65) }));
    assert.equal(found.status, 'found');
    assert.equal(found.lat, 1.2996);
  });
}

test('a position that can be far off says by how much', async () => {
  assert.equal((await findPosition(phone({ precise: at(3200.4) }))).roughM, 3200);
});

test('a refusal is told apart from a missing signal, and is not asked twice', async () => {
  const refused = phone({ precise: DENIED });
  assert.deepEqual(await findPosition(refused), { status: 'denied' });
  assert.deepEqual(refused.asked, ['precise']);
  assert.deepEqual(await findPosition(phone({ precise: TIMEOUT, coarse: TIMEOUT })), { status: 'unavailable' });
});

test('a browser without geolocation is reported, not thrown', async () => {
  assert.deepEqual(await findPosition(undefined), { status: 'unavailable' });
});

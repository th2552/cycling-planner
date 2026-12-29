import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRoute } from '../js/geo.js';
import { rainOnRoute, fetchForecast } from '../js/weather.js';
import { jsonReply } from './helpers.js';

const area = (name, longitude) => ({ name, label_location: { latitude: 1.3, longitude } });
const reply = (forecasts) => ({
  code: 0,
  data: {
    area_metadata: [area('West', 103.70), area('Mid', 103.80), area('East', 103.95)],
    items: [{
      valid_period: { start: '2027-01-01T08:00:00+08:00', end: '2027-01-01T10:00:00+08:00' },
      forecasts: Object.entries(forecasts).map(([a, forecast]) => ({ area: a, forecast })),
    }],
  },
});
const load = (f) => fetchForecast(async () => jsonReply(reply(f)));
const route = makeRoute([[103.71, 1.3], [103.82, 1.3]], 12000);
const ride = { departure: Date.parse('2027-01-01T08:30:00+08:00'), eta: Date.parse('2027-01-01T09:30:00+08:00') };

test('warns about rain only in areas the route passes, even between distant line points', async () => {
  const forecast = await load({ West: 'Cloudy', Mid: 'Thundery Showers', East: 'Heavy Rain' });
  const rain = rainOnRoute(route, ride, forecast);
  assert.equal(rain.status, 'rain');
  assert.deepEqual(rain.areas, [{ name: 'Mid', forecast: 'Thundery Showers' }]);
  assert.equal(rain.start, Date.parse('2027-01-01T08:00:00+08:00'));
});

test('rain elsewhere is not a warning', async () => {
  const forecast = await load({ West: 'Cloudy', Mid: 'Partly Cloudy (Day)', East: 'Heavy Rain' });
  assert.equal(rainOnRoute(route, ride, forecast).status, 'dry');
});

test('a ride outside the two forecast hours gets no verdict', async () => {
  const forecast = await load({ West: 'Showers', Mid: 'Showers', East: 'Showers' });
  const tomorrow = { departure: ride.departure + 86400000, eta: ride.eta + 86400000 };
  assert.equal(rainOnRoute(route, tomorrow, forecast).status, 'outside');
});

test('a failed or malformed answer is an error the caller can show', async () => {
  await assert.rejects(fetchForecast(async () => jsonReply('', 429)));
  await assert.rejects(fetchForecast(async () => jsonReply({ code: 0, data: {} })));
});

test('a ride that outlasts the forecast says so', async () => {
  const forecast = await load({ West: 'Cloudy', Mid: 'Cloudy', East: 'Cloudy' });
  assert.equal(rainOnRoute(route, ride, forecast).partial, false);
  assert.equal(rainOnRoute(route, { ...ride, eta: forecast.end + 60000 }, forecast).partial, true);
  assert.equal(rainOnRoute(route, { ...ride, departure: forecast.start - 60000 }, forecast).partial, true);
});

test('an area without a forecast is not called dry, and does not hide rain elsewhere', async () => {
  assert.equal(rainOnRoute(route, ride, await load({ West: 'Cloudy' })).status, 'unavailable');
  assert.equal(rainOnRoute(route, ride, await load({ West: 'Showers' })).status, 'rain');
});

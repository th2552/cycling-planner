import { distance, pointAt } from './geo.js';

const FORECAST_URL = 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast';
const SAMPLE_M = 500;
const WET = /rain|shower|thunder/i;

export async function fetchForecast(fetch) {
  const response = await fetch(FORECAST_URL);
  if (!response.ok) throw new Error(`forecast ${response.status}`);
  const { data } = await response.json();
  const { valid_period: period, forecasts } = data.items[0];
  const byArea = new Map(forecasts.map((f) => [f.area, f.forecast]));
  return {
    start: Date.parse(period.start),
    end: Date.parse(period.end),
    areas: data.area_metadata.map((a) => ({
      name: a.name, lat: a.label_location.latitude, lon: a.label_location.longitude, forecast: byArea.get(a.name) ?? '',
    })),
  };
}

export function rainOnRoute(route, { departure, eta }, { start, end, areas }) {
  if (departure >= end || eta <= start) return { status: 'outside', start, end };
  const passed = new Set();
  const samples = Math.max(1, Math.ceil(route.length / SAMPLE_M));
  for (let i = 0; i <= samples; i++) {
    const [lon, lat] = pointAt(route, (route.length * i) / samples);
    const away = (a) => distance(lon, lat, a.lon, a.lat);
    passed.add(areas.reduce((best, a) => (away(a) < away(best) ? a : best)));
  }
  const wet = [...passed].filter((a) => WET.test(a.forecast)).map(({ name, forecast }) => ({ name, forecast }));
  if (wet.length === 0 && [...passed].some((a) => a.forecast === '')) return { status: 'unavailable' };
  return { status: wet.length > 0 ? 'rain' : 'dry', partial: departure < start || eta > end, areas: wet, start, end };
}

const SEARCH_URL = 'https://photon.komoot.io/api/';
const SINGAPORE_BOX = '103.59,1.15,104.1,1.48';
const GENERIC = new Set(['mrt', 'lrt', 'station']);

const words = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export function matchStations(stations, text) {
  const wanted = words(text);
  if (wanted.every((w) => GENERIC.has(w))) return [];
  return stations
    .filter(([name]) => wanted.every((w) => words(name).some((part) => part.startsWith(w))))
    .map(([name, lat, lon]) => ({ name, address: '', lat, lon }));
}

export async function searchPlaces(text, fetch, signal) {
  const url = `${SEARCH_URL}?${new URLSearchParams({ q: text, bbox: SINGAPORE_BOX, limit: '6' })}`;
  const attempt = () => fetch(url, { signal });
  const response = await attempt().catch((error) => {
    if (signal?.aborted) throw error;
    return attempt();
  });
  if (!response.ok) throw new Error(`search ${response.status}`);
  const { features } = await response.json();
  // The box around Singapore also holds part of Johor.
  return features.filter((f) => f.properties.countrycode !== 'MY').map(({ properties: p, geometry }) => {
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const [lon, lat] = geometry.coordinates;
    return { name: p.name ?? street, address: [street, p.postcode].filter(Boolean).join(' '), lat, lon };
  });
}

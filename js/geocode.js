const SEARCH_URL = 'https://www.onemap.gov.sg/api/common/elastic/search';

export async function searchPlaces(text, fetch, signal) {
  const query = new URLSearchParams({ searchVal: text, returnGeom: 'Y', getAddrDetails: 'Y', pageNum: '1' });
  const response = await fetch(`${SEARCH_URL}?${query}`, { signal });
  if (!response.ok) throw new Error(`search ${response.status}`);
  const { results } = await response.json();
  return results.map((r) => ({
    name: r.SEARCHVAL, address: r.ADDRESS, lat: Number(r.LATITUDE), lon: Number(r.LONGITUDE),
  }));
}

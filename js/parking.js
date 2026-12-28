export async function loadParking(fetch) {
  const response = await fetch('data/parking.json');
  if (!response.ok) throw new Error(`parking ${response.status}`);
  const { source, updated, fields, rows } = await response.json();
  return { source, updated, spots: rows.map((row) => Object.fromEntries(fields.map((field, i) => [field, row[i]]))) };
}

// Matches the cron line in .github/workflows/refresh-parking.yml, which runs in UTC.
const REFRESH_DAY_UTC = 1;
const REFRESH_HOUR_UTC = 18;

export function nextRefresh(now) {
  const date = new Date(now);
  const inMonth = (offset) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, REFRESH_DAY_UTC, REFRESH_HOUR_UTC);
  return inMonth(0) > now ? inMonth(0) : inMonth(1);
}

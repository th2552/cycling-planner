export async function loadParking(fetch) {
  const response = await fetch('data/parking.json');
  if (!response.ok) throw new Error(`parking ${response.status}`);
  const { source, updated, fields, rows } = await response.json();
  return { source, updated, spots: rows.map((row) => Object.fromEntries(fields.map((field, i) => [field, row[i]]))) };
}

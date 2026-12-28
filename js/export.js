import { clock, toInput } from './time.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escape = (text) => text.replace(/[&<>"']/g, (c) => ENTITIES[c]);

const places = ({ start, stops, end }) => [
  { ...start, name: `Start: ${start.name}` },
  ...stops.map((s) => ({ ...s.spot, name: `${s.spot.name} ${clock(s.arrive)}` })),
  { ...end, name: `End: ${end.name}` },
];

export function toGpx(plan) {
  const waypoints = places(plan).map((p) => `<wpt lat="${p.lat}" lon="${p.lon}"><name>${escape(p.name)}</name></wpt>`);
  const points = plan.route.coords.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Cycling Planner" xmlns="http://www.topografix.com/GPX/1/1">
${waypoints.join('\n')}
<trk><name>Cycling route</name><trkseg>
${points.join('\n')}
</trkseg></trk>
</gpx>
`;
}

export function toKml(plan) {
  const placemarks = places(plan).map((p) => `<Placemark><name>${escape(p.name)}</name><Point><coordinates>${p.lon},${p.lat},0</coordinates></Point></Placemark>`);
  const line = plan.route.coords.map(([lon, lat]) => `${lon},${lat},0`).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Cycling route</name>
<Style id="route"><LineStyle><color>ff3c7d0a</color><width>5</width></LineStyle></Style>
<Placemark><name>Cycling route</name><styleUrl>#route</styleUrl><LineString><tessellate>1</tessellate><coordinates>${line}</coordinates></LineString></Placemark>
${placemarks.join('\n')}
</Document></kml>
`;
}

export const fileName = (departure, extension) =>
  `cycling-route-${toInput(departure).replace(/[-:]/g, '').replace('T', '-')}.${extension}`;

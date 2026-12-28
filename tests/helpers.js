// Builds a response in the shape BRouter returns for format=geojson.
export function brouterResponse(points, segments, trackLength) {
  const micro = (d) => String(Math.round(d * 1e6));
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {
        'track-length': String(trackLength ?? segments.reduce((sum, s) => sum + s.distance, 0)),
        messages: [
          ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy'],
          ...segments.map((s) => [micro(points[s.end][0]), micro(points[s.end][1]), '10', String(s.distance), '1000', '0', '0', '0', '0', s.tags, '', '0', '0']),
        ],
      },
      geometry: { type: 'LineString', coordinates: points.map((p) => [...p, 10]) },
    }],
  };
}

export const jsonReply = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

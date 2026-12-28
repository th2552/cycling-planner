"""Builds data/stations.json from LTA's station exits. Each station is placed at its most central exit."""
import json
import re
from collections import defaultdict
from pathlib import Path

from fetch_parking import http_get, km_between

EXITS = "https://api-open.data.gov.sg/v1/public/api/datasets/d_b39d3a0871985372d7e1637193335da5/poll-download"
OUTPUT = Path(__file__).resolve().parent.parent / "data" / "stations.json"


def title(name):
    return re.sub(r"\b(Mrt|Lrt)\b", lambda m: m[0].upper(), name.strip().title())


def stations(geojson):
    exits = defaultdict(list)
    for feature in geojson["features"]:
        lon, lat = feature["geometry"]["coordinates"][:2]
        exits[title(feature["properties"]["STATION_NA"])].append((round(lat, 6), round(lon, 6)))
    rows = []
    for name, points in sorted(exits.items()):
        centre = [sum(axis) / len(points) for axis in zip(*points)]
        rows.append([name, *min(points, key=lambda p: km_between(*p, *centre))])
    return rows


if __name__ == "__main__":
    rows = stations(json.loads(http_get(json.loads(http_get(EXITS))["data"]["url"])))
    OUTPUT.write_text("[\n" + ",\n".join(json.dumps(r) for r in rows) + "\n]\n")
    print(f"Wrote {len(rows)} stations")

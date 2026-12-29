import json
import re
import sys
from collections import defaultdict
from pathlib import Path

from fetch_parking import http_get, km_between

EXITS = "https://api-open.data.gov.sg/v1/public/api/datasets/d_b39d3a0871985372d7e1637193335da5/poll-download"
OUTPUT = Path(__file__).resolve().parent.parent / "data" / "stations.json"

NAMES_OF_CODES = {
    "CC9": "PAYA LEBAR MRT STATION",
    "CC30": "KEPPEL MRT STATION",
    "CC31": "CANTONMENT MRT STATION",
    "CC32": "PRINCE EDWARD ROAD MRT STATION",
    "DT4": "HUME MRT STATION",
    "DT18": "TELOK AYER MRT STATION",
    "DT36": "XILIN MRT STATION",
    "DT37 / TE31": "SUNGEI BEDOK MRT STATION",
    "NE18": "PUNGGOL COAST MRT STATION",
    "TE30": "BEDOK SOUTH MRT STATION",
}


def title(name):
    name = NAMES_OF_CODES.get(name.strip(), name)
    if re.search(r"\d", name):
        sys.exit(f"Add the name of station {name} to NAMES_OF_CODES.")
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

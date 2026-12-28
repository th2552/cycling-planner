"""Builds data/parking.json from LTA DataMall, or from the older data.gov.sg file when DataMall is unusable."""
import http.client
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATAMALL = "https://datamall2.mytransport.sg/ltaodataservice/BicycleParkingv2"
STATIC = "https://api-open.data.gov.sg/v1/public/api/datasets/d_937424cca6d1617288a82a7aeb89f76d/poll-download"
SINGAPORE_TIME = timezone(timedelta(hours=8))
OUTPUT = Path(__file__).resolve().parent.parent / "data" / "parking.json"

SOUTH, NORTH, WEST, EAST = 1.16, 1.48, 103.60, 104.10
KM_PER_DEG = 111.195
PROBE = (1.3329, 103.8480)  # Toa Payoh, dense with racks in every direction
RADII_KM = (5, 3, 2, 1, 0.5)
PAGE = 500
PAUSE_S = 0.05
MIN_SPOTS = 300  # the data.gov.sg file has about 400
FIELDS = ["lat", "lon", "name", "type", "racks", "sheltered"]


def grid(dist_km):
    """Centres of circles of radius dist_km that cover Singapore. Each circle covers its inscribed square."""
    step = dist_km * math.sqrt(2) / KM_PER_DEG * 0.99
    rows = math.ceil((NORTH - SOUTH) / step)
    cols = math.ceil((EAST - WEST) / step)
    return [(SOUTH + (r + 0.5) * step, WEST + (c + 0.5) * step) for r in range(rows) for c in range(cols)]


def km_between(lat1, lon1, lat2, lon2):
    return math.hypot(lat2 - lat1, (lon2 - lon1) * math.cos(math.radians(lat1))) * KM_PER_DEG


def http_get(url, headers=None, attempts=4):
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "cycling-planner", **(headers or {})}), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500 or attempt == attempts - 1:
                raise
        except (OSError, http.client.HTTPException):
            if attempt == attempts - 1:
                raise
        time.sleep(5 * 2**attempt)


def datamall_spots(lat, lon, dist_km, get):
    """Every record within dist_km. DataMall returns at most 500 at a time."""
    records = []
    while True:
        page = get({"Lat": lat, "Long": lon, "Dist": dist_km, "$skip": len(records)})
        if records and page and page[0] == records[0]:
            raise ValueError("DataMall ignored $skip, so results past 500 are out of reach")
        records += page
        if len(page) < PAGE:
            return records


def usable_radius(get):
    """The largest radius that DataMall honours, judged by how far its answers reach."""
    for dist in RADII_KM:
        try:
            records = datamall_spots(*PROBE, dist, get)
        except (ValueError, urllib.error.HTTPError):
            continue
        reach = max((km_between(*PROBE, r["Latitude"], r["Longitude"]) for r in records), default=0)
        if reach > 0.8 * dist:
            return dist
    raise ValueError("DataMall returned no usable parking around the probe point")


def row(lat, lon, name, kind, racks, sheltered):
    return [round(float(lat), 6), round(float(lon), 6), name.strip(), kind.strip(), int(float(racks or 0)), sheltered in ("Y", "Yes")]


def dedupe(rows):
    return sorted({(r[0], r[1], r[2]): r for r in rows}.values())


def from_datamall(key):
    def get(params):
        time.sleep(PAUSE_S)
        body = http_get(f"{DATAMALL}?{urllib.parse.urlencode(params, safe='$')}", {"AccountKey": key, "accept": "application/json"})
        return json.loads(body)["value"]

    dist = usable_radius(get)
    centres = grid(dist)
    print(f"DataMall: radius {dist} km, {len(centres)} grid points", flush=True)
    rows = []
    for i, (lat, lon) in enumerate(centres, 1):
        rows += [
            row(r["Latitude"], r["Longitude"], r["Description"], r["RackType"], r["RackCount"], r["ShelterIndicator"])
            for r in datamall_spots(lat, lon, dist, get)
        ]
        if i % 200 == 0:
            print(f"{i}/{len(centres)} grid points, {len(rows)} records", flush=True)
    return rows


def parse_static(geojson):
    rows = []
    for feature in geojson["features"]:
        lon, lat = feature["geometry"]["coordinates"][:2]
        cells = dict(re.findall(r"<th>(\w+)</th>\s*<td>(.*?)</td>", feature["properties"]["Description"]))
        rows.append(row(lat, lon, "Bicycle parking", cells.get("TYP_CD", ""), cells.get("RACK_CNT"), cells.get("SHLTR_IND")))
    return rows


def from_static():
    link = json.loads(http_get(STATIC))["data"]["url"]
    return parse_static(json.loads(http_get(link)))


def collect(key, datamall=from_datamall, static=from_static):
    if key:
        try:
            return "LTA DataMall", dedupe(datamall(key))
        except (OSError, http.client.HTTPException, ValueError, KeyError) as e:
            print(f"::warning::DataMall failed ({type(e).__name__}: {e}). Using the data.gov.sg file.")
    else:
        print("::warning::LTA_DATAMALL_KEY is not set. Using the data.gov.sg file.")
    return "data.gov.sg LTA Bicycle Rack", dedupe(static())


def save(source, rows, path=OUTPUT, today=None):
    """Writes the file only when the spots differ, so an unchanged month makes no commit."""
    if len(rows) < MIN_SPOTS:
        sys.exit(f"Only {len(rows)} spots found. Keeping the existing file.")
    old = json.loads(path.read_text()) if path.exists() else {}
    if old.get("rows") == rows:
        print("No change")
        return False
    head = json.dumps({"source": source, "updated": str(today or datetime.now(SINGAPORE_TIME).date()), "fields": FIELDS})[:-1]
    body = ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows)
    path.write_text(f'{head}, "rows": [\n{body}\n]}}\n')
    print(f"Wrote {len(rows)} spots from {source}")
    return True


if __name__ == "__main__":
    source, rows = collect(os.environ.get("LTA_DATAMALL_KEY"))
    if source != "LTA DataMall" and OUTPUT.exists() and json.loads(OUTPUT.read_text())["source"] == "LTA DataMall":
        sys.exit("Keeping the existing DataMall file, which is better than the fallback.")
    save(source, rows)

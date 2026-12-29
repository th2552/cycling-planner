# Cycling Planner (Singapore): Spec

Status: requirements agreed, not started. Handoff document for implementation.

## Summary
- Static web app, phone-first, hosted on *GitHub Pages*. No backend.
- Plans bike routes in Singapore in *3 modes*: roads allowed / no roads, fastest / no roads, cycling paths first.
- *Travel time = distance ÷ user speed* (no legal speed caps) + break time per stop.
- Puts *parking stops* (LTA yellow boxes and racks) along the route roughly every *X minutes of riding*.
- *Exports GPX or KML only* (for import into Google My Maps). No Google Maps link.
- *Rain warning* from NEA's 2-hour area forecast for areas the route passes through.
- Parking data is refreshed monthly by a *GitHub Action* using the LTA DataMall key stored as a repo secret.

## 1. User inputs
| Input | Type | Default | Notes |
|---|---|---|---|
| Start | address search / tap map / current location | none | all 3 methods required |
| End | address search / tap map / current location | none | all 3 methods required |
| Mode | A / B / C | C | see §2 |
| Speed | km/h | *10* | used for all segments, not capped |
| Stop interval X | minutes | 30 (assumption; user didn't specify) | riding time between stops |
| Max detour | metres | *150* | max straight-line distance from parking to route |
| Break time | minutes | *5* | added to total time per stop |
| Departure time | datetime | now | used for arrival times and rain check |

- No via points.
- Remember the last-used settings in localStorage (wrap reads and writes in try/catch).

## 2. Route modes
All modes:
- Never use expressways (highway=motorway, motorway_link) or road tunnels.
- Never use pedestrian-only paths (bicycle=no; treat bicycle=dismount as forbidden).
- Avoid steps (forbidden or very high cost).

| Mode | Name | Behaviour |
|---|---|---|
| A | Roads allowed | Roads, cycling paths, PCN and footways all allowed. Slight preference for cycleways/PCN. |
| B | No roads, fastest | Never ride along roads. All footways, cycleways, PCN and shared paths have *equal cost* → shortest path = fastest (constant speed). Road crossings allowed freely. |
| C | No roads, cycling paths first | Never ride along roads. Strongly prefer cycleways / PCN / bicycle=designated. Plain footways only to fill gaps (cost ≈ 2–3× a cycleway, tunable). *Road crossings only if really needed* (high crossing penalty). |

"Riding along roads" = highway in {trunk, primary, secondary, tertiary, unclassified, residential} and their `_link`s.
- service / living_street (e.g. HDB carpark access roads): allowed only as connectors at high cost in B and C. Tunable; revisit after testing.
- Crossings: OSM footway=crossing / highway=crossing segments. In C, add a large initial cost per crossing.

## 3. Routing engine
- *BRouter* (OSM-based), with one custom profile per mode: profiles/mode-a.brf, mode-b.brf, mode-c.brf.
- Public server: https://brouter.de/brouter?lonlats=LON,LAT|LON,LAT|...&profile=NAME&alternativeidx=0&format=geojson
- Custom profiles: brouter-web uploads profile text and gets back a temporary profile id. *Verify* that this endpoint can be called from our origin (CORS) and how long ids last.
- Fallback if blocked: a Cloudflare Worker relay on a free *.workers.dev subdomain (no custom domain needed), or self-hosted BRouter with Singapore segment files.
- From the GeoJSON response, use the track geometry, total distance and per-segment way tags to show a *surface breakdown*: % cycleway/PCN, % footway, % road. This is how we check that each mode behaves as intended.

## 4. Travel time
- Riding time = route distance ÷ speed. No caps by path type.
- Total time = riding time + (number of stops × break time).
- Show: distance, riding time, total time, ETA, and each stop's arrival and departure times.

## 5. Parking stops
*Data*: data/parking.json, built from LTA DataMall Bicycle Parking. Fields: Description, Latitude, Longitude, RackType, RackCount, ShelterIndicator. Use both yellow boxes and racks.

*Algorithm*
1. Compute the base route (start → end).
2. Walk along the route by riding time. For each interval:
   - target = last stop (or start) + X minutes.
   - Candidates = parking within the *max detour* of the route between ~50% X and the target. Pick the *latest* candidate before the target, so gaps stay ≤ X.
   - If none, use an earlier spot when it brings the destination within X. No leg is then too long.
   - If none, look a short way past the target and flag "gap longer than X" on that stop.
   - Tie-break: equal distance → prefer the higher RackCount, then sheltered.
3. Stop once the remaining ride to the destination is ≤ X.
4. Re-route through the chosen stops as BRouter waypoints, then recompute the times once.
5. Show the stops on the map and in a list (name, type, rack count, sheltered, detour metres, arrival time).

## 6. Rain warning (bonus)
- API: NEA 2-hour forecast via data.gov.sg real-time API (two-hr-forecast; *verify* current endpoint and rate limits). Updated every 30 min, per named area (~47 areas, each with a lat/lon label point).
- Sample the route every ~500 m and assign each sample to the nearest area label point.
- Warn if any of those areas has a forecast containing "Rain", "Shower" or "Thunder". List the affected areas and the forecast valid period.
- Non-blocking banner. If the API fails, show "rain check unavailable".

## 7. Export
- Buttons: *Export GPX* and *Export KML*. No Google Maps link.
- Contents: full route line, start, end, and every stop as a waypoint/placemark (name = parking description + arrival time).
- File name: cycling-route-YYYYMMDD-HHMM.gpx / .kml.
- Tell the user to import it in Google My Maps; it then appears in the Google Maps app under Saved → Maps.

## 8. Map and geocoding
- Leaflet, with OneMap base tiles (follow OneMap's attribution rules) or OSM tiles.
- Optional overlay: NParks PCN lines (data.gov.sg Park Connector Loop / NParks Tracks GeoJSON).
- Address search: OneMap search API (*verify* whether it still works without a token).
- Current location: navigator.geolocation (works on GitHub Pages because it serves HTTPS).

## 9. Parking data refresh
- scripts/fetch_parking.py:
  - Reads LTA_DATAMALL_KEY from the environment.
  - Calls DataMall BicycleParkingv2 (Lat, Long, Dist in km; header AccountKey) over a grid covering Singapore (lat 1.16–1.48, lon 103.60–104.10).
  - Grid step ≤ Dist × √2 so the circles leave no gaps. *Verify the max Dist* to keep the call count reasonable. Throttle requests.
  - Dedupe by (lat, lon, description), then write data/parking.json.
  - Fallback if the API is unusable: data.gov.sg "LTA Bicycle Rack (GEOJSON)" static download (older data).
- .github/workflows/refresh-parking.yml:
  - schedule: cron "0 18 1 * *" (02:00 SGT on the 1st) plus workflow_dispatch.
  - permissions: contents: write.
  - Runs the script and commits only if the file changed.
- Secret: repo Settings → Secrets and variables → Actions → LTA_DATAMALL_KEY. *The key must never appear in client code or the repo.* The LTA SDK key is not used.

## 10. Repo layout

index.html
css/style.css
js/app.js            # UI, state, map
js/routing.js        # BRouter calls, profiles, surface breakdown
js/stops.js          # stop placement
js/weather.js        # NEA rain check
js/export.js         # GPX/KML
profiles/mode-a.brf  mode-b.brf  mode-c.brf
data/parking.json
scripts/fetch_parking.py
.github/workflows/refresh-parking.yml
SPEC.md  README.md

No build step; plain ES modules.

## 11. Acceptance checks
- Same start and end: A ≤ B ≤ C in distance (usually), and C has the highest % cycleway/PCN.
- B and C never include a riding segment on the road classes in §2.
- With X = 20, speed = 10: no gap between stops is > 20 min unless flagged. Every stop is ≤ the detour distance from the route.
- Total time = riding time + stops × break time.
- Exported GPX and KML both import into Google My Maps with the line and stops shown.
- Works on a phone-sized screen (≈ 380 px wide).

## 12. Out of scope (for now)
Google Maps link export, via points, speed caps/legal-limit warnings, live bike availability, operator-specific (HelloRide) parking data.

## 13. Open risks
1. Whether brouter.de accepts custom profiles from another origin (CORS).
2. OSM tagging of LTA pedestrian-only paths and Singapore footways may be incomplete.
3. DataMall max Dist and the grid call count.
4. The rain forecast is per area and covers a 2-hour window, not an exact next-hour forecast.

## 14. Saved routes
Added on 2026-12-29.
- A planned route can be saved in localStorage: its line, surface, stops and settings, not only the search.
- State: New (at first) or Verified. Notes: free text. Both can be changed at any time.
- Opening a saved route shows the same line without a route request. Times and the rain check start from now.
- A saved route can be deleted, after a confirmation.

## References
- LTA DataMall: https://datamall.lta.gov.sg/content/datamall/en/dynamic-data.html
- DataMall field names (SDK docs): https://landtransportsg.readthedocs.io/en/latest/package/landtransportsg.active_mobility.html
- NParks Tracks / PCN: https://data.gov.sg/datasets/d_306cc1018cb733346681883ee6d73054/view
- LTA cycling paths: https://data.gov.sg/datasets/d_8f468b25193f64be8a16fa7d8f60f553/view
- LTA Bicycle Rack GeoJSON: https://data.gov.sg/datasets/d_937424cca6d1617288a82a7aeb89f76d/view
- NEA 2-hour forecast: https://data.gov.sg/datasets/d_91ffc58263cff535910c16a4166ccbc3/view
- BRouter: https://wiki.openstreetmap.org/wiki/BRouter
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits

## Implementation notes
Checked on 2026-12-28.
- brouter.de accepts custom profiles from any origin (`Access-Control-Allow-Origin: *`), so no relay is needed. It answers 500 for a profile it no longer has, and the app then uploads it again.
- OneMap search answers 401 without a token. Place search uses a local LTA station list and Photon instead.
- The NEA forecast works at `https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast` without a key and allows any origin.
- When no parking lies in the second half of the interval, the next spot after it is used and flagged, however far it is.
- The straight-line detour to a spot counts towards the gap. Final warnings use the re-routed distances.
- The PCN overlay (§8, optional) is not built.
- DataMall limits `Dist` to 0.5 km, so a refresh makes about 4,100 calls and takes 27 minutes.
- The cron in §9 runs at 18:00 UTC on the 1st, which is 02:00 on the 2nd in Singapore, not the 1st. The app shows the real time.
- When a real detour makes a leg longer than X although placement expected it to fit, the app places the stops once more with a shorter reach. This can add a third route request.

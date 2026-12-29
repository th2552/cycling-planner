---
name: verify-cycling-planner
description: Drives the Cycling Planner web app in a phone-sized browser against the live route, map, search and weather services, and saves screenshots, videos and exports as proof. Use after changing index.html, css, js, profiles or data, or after a deployment.
---

# Verify the Cycling Planner app

The app is static. It has no build step, login or database.

## Launch

```sh
python3 -m http.server 8080 & echo $! > /tmp/planner.pid
```

It is ready when `curl -sf http://localhost:8080/data/parking.json` answers. To check the deployed site, skip this step and pass `--url https://th2552.github.io/cycling-planner/`.

## Doctor

```sh
curl -sf http://localhost:8080/js/app.js | cmp - js/app.js && echo "this checkout is being served"
curl -s --data-binary @profiles/mode-c.brf https://brouter.de/brouter/profile
```

The second command must return a `profileid` and no `error`. The machine needs access to `brouter.de`, `www.onemap.gov.sg`, `api-open.data.gov.sg` and `photon.komoot.io`.

## Drive

```sh
NODE_PATH=$(npm root -g) .claude/skills/verify-cycling-planner/drive.cjs --out evidence
```

Options: `--url`, `--out`, `--from`, `--to`, `--interval`. The default trip is one-north MRT to Clementi MRT. It needs Playwright with Chromium and takes about 40 seconds. It types, taps and downloads as a rider does, and it reads road use from BRouter's own answer, not from the app. Add `--interval 10` to force more stops on a short trip.

`operation killed by thread-priority-watchdog` means brouter.de is busy. The app retries three times. If a run still fails with "The route server is busy", run it again later.

`ui-regressions.cjs` in the same folder replays interface bugs from earlier reviews with every service mocked. It takes `--url` too. Run it after changing `js/app.js`; it takes about 40 seconds.

## Evidence

`evidence/` holds `1-form.png`, `2-mode-{a,b,c}.png`, `3-details.png`, `4-fullscreen.png`, `5-history.png`, `6-saved.png`, `7-saved-list.png`, `mode-{a,b,c}.webm`, the GPX and KML files, and `results.json`. Look at the screenshots, because the checks do not judge layout. Git ignores the folder.

## Cleanup

```sh
kill "$(cat /tmp/planner.pid)"
```

The evidence stays. The feature map is in [features/README.md](features/README.md).

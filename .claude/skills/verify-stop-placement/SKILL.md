---
name: verify-stop-placement
description: Checks parking stop placement (placeStops in js/stops.js) against every parking layout in a bounded grid. Use when changing js/stops.js or the stop rules in SPEC.md section 5.
---

# Verify stop placement

**Promise:** the rider never rides longer than the chosen interval without either a parking stop or a warning.
**Harm if broken:** a rider relies on a rest stop that is not there, or gets false warnings.

## Run

```sh
npm run verify:stops -- --mutants
```

It takes under a second and needs only Node. It runs the real `placeStops`, not a model. JavaScript has no practical verifier, so the check enumerates every input up to a bound.

## Properties

1. Stops move forward and lie before the destination.
2. Every stop is a real parking spot.
3. A gap longer than the interval is flagged.
4. A gap is flagged only when no spot was in time, not even an early one from which the destination is in reach.
5. The latest spot in time is chosen, within 30 m.
6. No stop is added once the destination is in reach.
7. The last leg is flagged exactly when it is too long.
8. A stop in the first half of the interval is made only when it brings the destination within reach.
9. A long last leg is accepted only when no spot would split it into two legs that fit.

`--mutants` breaks the source in nine ways and expects each to be caught.

## Scope

Covered: routes of 100 to 1,000 m in 100 m units, intervals of 200, 300, 400, 500 and 700 m, and at each unit no parking, parking on the route, or parking 50 m away. That is 147,620 cases. Real routes are longer and their spots are not on a grid, so a pass is evidence for them and not a proof.

Not covered: `findCandidates`, `matchStopsInRidingOrder`, `buildSchedule`, the re-routed distances, and two spots at one point. Unit tests in `tests/stops.test.js` cover those with examples.

## Read a failure

`FAIL "property" fails on a ... route` gives the smallest layout. Replay it by calling `placeStops(length, step, candidates)`. If the stops break the promise, the code is wrong. If the promise itself changed in `SPEC.md` section 5, change `violated` in `tests/exhaustive-stops.js` first, and then the code. A `SURVIVED` line means a property lost its teeth. A "no longer matches" error means a mutant needs the new source text.

## Coverage record

| Check | Covers | Confirmed at |
| --- | --- | --- |
| `tests/exhaustive-stops.js` | `placeStops`, `better` in `js/stops.js` | `ba6cee1` |

After a change to the covered functions, move the commit forward only once you have confirmed that the properties still describe the code.

# Parking stops

## Sub-features

Numbered map pins, timeline with arrival and departure, warning when a leg is longer than the interval.

## How to get to it (user POV)

Set **Stop every** under **Ride settings** to less than the riding time, then plan.

## Driving it with Playwright

Fill `[name=intervalMin]`, plan, and read `.timeline li:has(.pin.stop)`. Warnings are `.timeline .warn`.

## Gotchas

- Warnings use the final route, so a long real detour can cause one even when the straight-line estimate fitted.
- The placement rules have their own check in the `verify-stop-placement` skill.

# Export

## Sub-features

GPX and KML, both with the line, start, stops and end.

## How to get to it (user POV)

Plan a trip, then press **Export GPX** or **Export KML** under the timeline.

## Driving it with Playwright

Wait for the `download` event while clicking the button named `Export GPX` or `Export KML`.

## Gotchas

- Importing into Google My Maps needs a Google sign-in, so the driver checks only that the file is well formed and complete.

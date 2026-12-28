# Plan a trip

## Sub-features

Place search, map tap, current location, swap, three modes, ride settings, rain banner, surface bar, language switch.

## How to get to it (user POV)

Open the page, fill Start and End, choose a mode, and press **Plan route**. **Edit** brings the form back.

## Driving it with Playwright

Type in `#start` or `#end`, then click `#start-list [role=option]`. Pick a mode with `.modes label:has([value=c])`. Press `#plan`, then wait for `#result .stats` or `#error:not([hidden])`. The rain banner `.rain` appears a moment later.

## Gotchas

- Changing the text of a place clears the chosen place until an option is picked.
- Stations come from `data/stations.json`. Other places come from Photon, which sometimes drops connections.
- The rain check covers about two hours, so a later departure shows that it does not apply.

# Saved routes

## Sub-features

Save the route on screen, mark it New or Verified, write notes, open it again, delete it.

## How to get to it (user POV)

Plan a trip, then press **Save route** under the rain banner. State and notes save as you change them. **Saved routes** is under **Plan route**, so press **Edit** or reload to reach it.

## Driving it with Playwright

Click `#save`, then `.modes label:has([value=verified])` and type in `#notes`. Rows are `#saved li`: the first button opens, `.delete` deletes. Accept the browser dialog with `page.once('dialog', ...)`.

## Gotchas

- Opening a saved route sends no route request. Its times and rain check start from now.
- Each route has its own localStorage key, `cycling-planner-saved:<id>`. Damaged entries are not listed.

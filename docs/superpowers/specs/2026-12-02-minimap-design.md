# Mini seat map on the 3D view: design

Date: 2026-12-02. Status: approved by the owner in chat ("yes do it").

## Why
Picking a seat in 3D today means switching to the 2D Seats view (or tapping a block, then a seat). The owner wants seats one click away from the 3D view. A mini map also tells you where you are sitting while you look around.

## Goals
- Desktop (>= md): a live mini map below the view bar on the left. Click a seat dot to fly there. Your seat is marked; the open block is highlighted; a Best views toggle lights the top 10% per category (same rule as the grid). Collapsible.
- Phone (< md): a small thumbnail in the same corner. Tapping it opens the full seat grid (44 px seats) as a sheet over the 3D view; picking a seat flies there and closes the sheet.
- The 3D / Seats toggle stays.

## Non-goals
- No Best views glow in the 3D scene itself (later, if wanted).
- No tappable seats on the phone thumbnail (8 px targets fail Fitts's law).

## Constraints
- DOM/SVG only: adds no draw calls (3D is at 57 of 60).
- Must not cover the seat dock or the 3D/Seats toggle at 360x640, 390x664 or desktop.
- Shown only while the 3D view is shown.

## Approaches
1. **Corner mini map, phone opens the full grid as a sheet (chosen).** One click on desktop; phones keep 44 px targets.
2. Tiny tappable map on phones too: fewer taps, but targets far below 44 px. Rejected.
3. Block-only mini map (tap a block, not a seat): easy targets but saves no clicks. Rejected.

## Builder's calls
- Map drawn top-down from the layout's real seat positions (curved rows, screen at the top), so it matches the 3D hall.
- Click picks the nearest seat within 0.6 m in hall space; hover enlarges that seat and names it (row, seat, view score).
- Best views state lives in the view store so the grid chip and the mini map chip stay in sync.
- The SVG is aria-hidden; keyboard and screen-reader users have the Seats grid and the phone's "Open seat map" button.
- UX laws: Fitts / minimize target distance (one click from 3D), Jakob (game-style corner minimap), Von Restorff (your seat and best seats stand out), Hick (one Best views toggle), Tesler (the map does the hunting).

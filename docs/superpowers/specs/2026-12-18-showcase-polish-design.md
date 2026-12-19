# Pitch site finish: showcase polish (2026-12-18)

## Intent
FocalPass is a showcase of how the owner thinks, plans and directs. The site must prove it by working, not by explaining. No sales funnel, no decision stories, no case-study text.

## Goals
- Tour reads true: the best seat looks best, the flagged seat shows its flag.
- Nothing on the page that is another company's number.
- The site ends on the working controls.

## Non-goals / anti-goals
- No pricing, demo request, "for venues" page, stats row, or "how it was made" section.
- No phase 2 venues, booking, QR, admin.
- No real-phone check now (owner deferred).

## Approaches
A. Polish and trim the existing site (chosen by owner). B. Add a case-study section (rejected: owner wants no telling). C. Build a venue sales page (rejected: project is a showcase, not a sale).

## Design
1. Remove the stats row and the three borrowed-figure stops on the cinema screen (and their cards, python art/opening/screen_cards.py outputs, the phone compact card, sources).
2. Tour = three seats, best first: L-6 (reclining, fix lighting and framing so it reads clearly), then A-11 and F-9 with their "too close" flags. Score and plain flag come from the existing seat UI. Order and the third seat are the builder's call (marked as such).
3. End on "Your turn": controls return (recline, lights, Scope/Flat, audience, Best views, seat map). Footer stays; sales button removed.
4. Keep the owner rule: camera never leaves the hall; draw-call budget 60 (L-6 was 54).

## Constraints
Tests: unit + e2e + prod budget stay green. Desktop and phone ship together (360x640, 390x664 browser check). UX laws apply. No hosting, no push unless asked.

## Left to the builder
Exact L-6 camera/lighting values, tour timings, scroll-stop copy (score-led, minimal).

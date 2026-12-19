# FocalPass showcase v2: the hall all the way down

Date: 2026-12-06. Owner: Vibhanshu Pandey. Status: approved in conversation 2026-12-06 ("go ahead with the things we discussed"). Revises docs/superpowers/specs/2026-12-06-showcase-page-design.md (v1, built the same day); everything v1 says still holds unless changed here.

## What changed and why (owner, after using v1)

- **Landing is the overview** (whole hall from the back), not Row F's seat view. First visit: opening, title at Row F, then the camera rises to the overview. Repeat visits, Skip, Esc, reduced motion: straight to the overview.
- **Scrolling back to the top always returns to the overview** (the screen people scrolled from).
- **Tell people to scroll:** on the overview the cinema screen itself shows "SCROLL TO TAKE A SEAT" with a down arrow, plus a small bouncing "Scroll for the tour" cue at the bottom. Both go once the visitor scrolls.
- **Back button during the tour:** top-left, where the seat view's Back sits; it returns to the overview (scrolls to the top).
- **No flat sections except the footer.** The figures move onto the cinema screen; "Your turn" moves onto the screen too, with no button: the controls come back by themselves.

## The page (top to bottom)

1. Opening (unchanged film), ending in the overview with the screen showing "SCROLL TO TAKE A SEAT".
2. Tour stops (seat changes as you scroll, as v1):
   1. Row F, Seat 9: your view.
   2. Row A, Seat 11: too close (score + flags).
   3. Row L, Seat 6: best in the house, reclines, lights to film.
   4. Row L, Seat 6 (camera stays): the screen shows the three figures (+7.6% more bookings, 1 tier better seats booked, ~0 refund requests). The caption card names them as other view-from-seat products' results and carries the three source links (unchanged sources and quotes from v1).
   5. Row L, Seat 6 (camera stays): the screen shows "YOUR TURN / PICK ANY SEAT"; the seat map, view bar and dock come back here, controls on. Picking a seat on the map works as anywhere else.
3. Footer: "Built by Vibhanshu Pandey", vibhanshupandey.com, and "Open the full cinema" (/cinema).

## Behaviour

- Free vs tour: the tour (controls hidden, input off, Back button shown) covers stops 1-4; stop 5 is free (controls on) while its card is current. At the top (above the cards) it is free in the overview.
- Leaving the tour upward (back above the first card) puts the camera back in the overview and the screen back to the scroll message.
- The v1 rules stay: one flight per stop once scrolling rests, the tour never runs behind the seat grid, the stage height (not the window) decides when the tour starts, wheel and one finger always scroll the page on home.
- No WebGL: each card shows its still; stops 4 and 5 show their screen pictures as the still.

## Decided by the builder, owner to check

- Stops 4 and 5 at Row L, Seat 6 (no camera move; you end in the best seat, as discussed).
- The screen pictures are drawn like the title card (Pillow + Big Shoulders, 2048x857, warm projected-light falloff), text kept to the middle so phones read it.

## Non-goals and anti-goals

As v1. No new numbers, no form, no how-it-was-built.

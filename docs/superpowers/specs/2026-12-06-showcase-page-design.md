# FocalPass: showcase page below the opening

Date: 2026-12-06. Owner: Vibhanshu Pandey. Status: draft for owner review.

## Intent

The home page today is the 10 s opening, landing in the live seat view at Row F Seat 9, with nothing after it. This adds the rest of the page.

Who it is for (owner): anyone looking at the projects Vibhanshu builds, a user, a manager, a recruiter. Nobody buys anything here. What they should feel (owner): **immersed, and that this is a great product that would really help**. "We" means Vibhanshu personally; the page is signed by him and points to vibhanshupandey.com.

This replaces the 2026-11-25 idea of a sales pitch (pricing, demo requests) for now: it is a product showcase, not a sales page.

## Goals

1. Keep the immersion going after the opening: the first part of the scroll happens inside the live 3D hall.
2. Make the product's value obvious in plain words: see the screen from your seat before you pay, know which seats are good, and why that helps buyers and cinemas.
3. Show the craft (Blender kit, the opening, the seat inspector) so a viewer sees how much went into it.
4. Let the viewer try it themselves.
5. Desktop and phones ship together (360x640, 390x664, 1440), smooth on phones.

## Non-goals

Pricing, a contact or demo-request form, sign-up, analytics, hosting (owner rule: nothing goes live until every phase is done), other venue types (phase 2), new 3D features.

## Anti-goals

- Generic AI landing page: gradient blobs, emoji icons, "Revolutionize your…" copy, stock 3D shapes, centered hero with two buttons.
- Any number we cannot source. Only the three verified figures below, each linked to its source.
- Scroll-jacking that traps or fights the page scroll, especially on phones (FocalPass phase 1 rule: the canvas never traps page scroll).
- A heavier page: the hall is already near the 60 draw-call cap.

## Approaches (owner picked C, 2026-12-06, from browser mockups)

- **A. The whole page is the cinema.** The 3D hall stays live all the way down; each scroll moves the camera. Most immersive, heaviest on phones, and the numbers/how-it-was-built content reads badly over 3D.
- **B. Normal chapters.** Flat sections with pictures and a live demo at the end. Smooth everywhere, but only the opening is immersive.
- **C. Both (chosen).** Three scroll beats inside the live hall where immersion matters, then clean sections for the numbers and how it was built, then "your turn", then the signature. Immersive where it counts, light everywhere else.

## The page (top to bottom)

1. **Opening** (exists): first visit plays the film into Row F Seat 9; repeat visits, Skip, Esc and reduced motion land straight in the seat view. Unchanged.
2. **Live hall, three beats** (new). The canvas stays pinned (sticky, full stage height) while three caption cards scroll past it. When a card reaches the middle of the screen, the camera flies to its seat with the existing fly-in (1.2-2.5 s); scrolling back flies back. The page scroll itself is never taken over.
   - Beat 1, **stalls-F-9** (score 71): "This is Row F, Seat 9. This is your view, before you pay."
   - Beat 2, **stalls-A-11** (score 59, flags steep + too close): "Row A. Too close, neck up. FocalPass tells you before you book." The score and its flags show in the caption.
   - Beat 3, **recliners-L-6** (score 98, best in the house): "The best seat in the house. Lean back." The recliner reclines (existing setRecline) once the camera lands; the lights go to film.
   - Then the canvas unpins and scrolls away.
3. **Why it matters** (new, flat). Three figures from other view-from-seat products (the copy says so: they are not FocalPass's own results), each linked; quotes checked on the live pages 2026-12-06:
   - **+7.6% conversion**: TickX, "7.6% Increase in conversion rates" for clients using View from Seat. https://www.tickx.com/solutions/view-from-seat
   - **One tier better**: Preevue's A/B tests across venues, "people book a seat that, on average, is one tier better" (The Stage, 2026-05-22, promoted content). https://www.thestage.co.uk/promoted-content/ten-years-and-still-going-strong-how-preevue-became-a-quiet-industry-force
   - **Refunds almost to zero**: Elche CF with 3D Digital Venue, "season ticket refund and change requests drop almost to zero" (English case study, no translation needed). https://3ddigitalvenue.com/es/how-elche-cf-eliminated-season-ticket-refunds-with-3d-seat-visualization/
   One line under them: what FocalPass adds (every seat scored with real cinema maths, works on phones, recliners and accessibility).
4. **How it was built** (new, flat). Three tiles with a still or short muted loop each: the Blender seat and hall kit, the opening (reel, projector, beam), the seat inspector (every seat measured, 0-100 scores). One or two plain sentences each.
5. **Your turn** (new). A button that scrolls back up into the hall and hands the visitor the normal seat view (seat map, dock, any seat), plus a link to /cinema.
6. **Signature** (new). "Built by Vibhanshu Pandey", link to vibhanshupandey.com. No contact form.

Phones: same order. The beats run in the phone stage (72svh, as the seat view does today); captions sit below the stage instead of over it if they would cover the view. The phone seat-map thumbnail and dock stay hidden during the beats (they belong to "your turn").

## Constraints

- Existing stack and components only: Next.js App Router, React Three Fiber scene in OpeningHome / CinemaView, the view store (selectSeat, playScript, setRecline, setLighting), Tailwind, Big Shoulders for display type. No new 3D library, no scroll library unless the builder shows it is needed (IntersectionObserver is enough for "card reached the middle").
- Draw calls stay within the 60 cap at every beat on desktop and phones; the canvas stops rendering (frameloop off) once it has scrolled out of view.
- Reduced motion: beats cut instead of flying; no autoplaying loops.
- No WebGL: the beats show stills (from the existing renders) instead of the live hall.
- Every UI decision names its UX law (owner rule); desktop + phone checked in the browser before commit.
- Copy is short and plain (owner's writing rule): no hype words.

## How the hall behaves (settled after the builder check)

- **One stage, one canvas.** The opening's stage is the beats' stage; no second canvas.
- **Two modes on that stage: free and tour.** The opening ends in free mode as today (seat view, view bar, seat map, dock). As soon as the first caption card starts to scroll in, the stage switches to tour mode: the controls fade out, canvas input is off, and the beats drive the camera. If the visitor had picked another seat at the top, Beat 1 brings them to F-9 (it is a guided tour). Scrolling back up to the top puts it back in free mode at whatever seat the last beat left.
- **Your turn** scrolls to the top and switches to free mode with the last beat's seat; the beats stay off until the visitor scrolls back down into the caption cards.
- **Scrolling back** replays the earlier beat (fly back, recline returns upright, lights back to their state for that beat). Fast scrolling past several cards flies only to the last one reached.
- **Phones:** the home stage stays full height (h-svh) through the opening so the film is not resized. In tour mode and in free mode on the home page, one finger scrolls the page and two fingers look around (the phase 1 rule: the canvas never traps page scroll); the seat view's one-finger look-around stays on /cinema. A short "Scroll" hint shows at the bottom of the stage after the title. Captions sit over the lower part of the stage on desktop and below the view on phones if they would cover the seat's view.

## Media for the tiles and the no-WebGL fallback

Screenshots of the live hall taken by a Playwright script (the same views the visitor would see, 3 beat stills + inspector seat view), saved as WebP in public/showcase/; the opening tile uses frames of the existing film; the kit tile uses art/review sheets. No new Blender renders.

## Decided by the builder (Claude), owner to check

- Seats for the beats: F-9, A-11, L-6 (a normal seat, a bad one, the best one; the story is "you will know before you book").
- Beats are triggered by scroll position, not scrubbed: scrubbing a camera along a fly path fights the page scroll on phones.
- The three numbers are the only figures on the page.
- Tile media come from art already in the repo (opening stills, inspector renders, kit review sheets); short loops are encoded from existing frames, no new renders.

## Left to the builder

Exact copy wording within the lines above, spacing and type scale, caption card styling, loop lengths and sizes (keep page weight sensible), test structure.

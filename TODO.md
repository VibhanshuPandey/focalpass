# FocalPass: where we are

Updated 2026-11-25. Resume from here.

## Done: phase 1 (cinema in 3D), branch `phase1-cinema`, not merged, no remote

- Cinema from JSON (240 seats, 2 tiers), procedural layout, eye-level seat view, eased fly-in.
- Overview -> section -> seat on desktop; phones get a 3D/Seats toggle and a 44 px 2D seat grid.
- Falls back to the grid when 3D is unavailable or crashes.
- Tests: `pnpm test` (31 unit), `pnpm e2e` (34 browser tests over desktop 1440, phone 360 and 390), `pnpm e2e:prod` (production build check).
- Screenshots: `SHOT_DIR=<folder> pnpm exec playwright test tests/e2e/screenshots.spec.ts`.
- Run it: `pnpm dev` then http://localhost:3100/cinema

## Not done / open

- **FPS on a real phone not measured.** Headless tests render in software. Open /cinema on your phone (same Wi-Fi, http://<pc-ip>:3100/cinema) and check it feels smooth.
- Deferred minors from the review: WebGL probe does not release its test context; `parseVenue` reports only the first problem; perf check counts seat meshes, not draw calls; `leva` installed but unused; README is boilerplate; reduced-motion test waits 150 ms (plan said 100).
- Not hosted anywhere. Owner rule: no hosting until every phase is done.

## Next session

1. **Scope change (owner, 2026-11-25):** this must become a site you can pitch to theatres and investors, and must not look like generic AI output. Mainly **A: an add-on venues drop into their existing booking flow** (BookMyShow, District, own site), maybe **B: own booking platform** later. Needs a design pass first: pitch/landing site, "for venues" page, pricing, demo request, then the live demo inside it. Use only sourced numbers (see Documents/Projects/ticketing-research-2026-11-22.md).
2. Then phase 2: arena, cricket stadium and theatre with balcony from the same engine.
3. Phases 3-6 as in the design doc (booking + holds + 50-buyer test, QR tickets, admin, polish).

## Decisions made by the builder during phase 1 (check these)

- Setup: Ruling: work on branch phase1-cinema off a docs-only main commit — fresh repo, keeps main clean — cost if wrong: none.
- Task 1: Ruling: scaffolded in a sibling folder and copied in — create-next-app refuses a non-empty dir — none.
- Task 1: Ruling: dropped r3f-perf; it bundles drei 9 (React 18 / fiber 8) which clashes with fiber 9. Use drei <Stats/> + gl.info draw-call readout instead — cost: lose r3f-perf's GPU panel.
- Task 1: Ruling: @types/node ^22 (vitest 5 peer) — none.
- Task 1: Ruling: Next 16.4.6 (latest) instead of 15 — current stable — none.
- Task 2: Ruling: prices live in venue.categories, rows reference a category key; aisles = gap after seat n (1..seats-1) — spec said price per row; this is needed for event overrides later — cost: none.
- Task 2: Ruling: vitest.config.ts -> .mts (ESM warning) — none.
- Task 4: Ruling: overviewPose/sectionPose take an aspect argument and sectionPose takes layout instead of venue — fitting a portrait phone screen needs the aspect; plan signature could not satisfy the frustum test on phones — none.
- Task 5: Ruling: zustand vanilla store via createViewStore(layout) instead of a global useView hook — testable without React — none.
- Task 5: Ruling: seat view = look-around by putting the orbit target 0.1 m ahead of the eye; e2e compares camera position + look direction, not target — camera-controls orbits around its target — none.
- Task 5: Ruling: added test hook seatScreen(id) so the mouse test clicks a real seat instead of a fixed pixel (fixed pixels landed between rows) — none.
- Task 5: Ruling: leva not wired (YAGNI); dev panel is drei <Stats/> — none.
- Task 6: Ruling: touch-action handled by a data-touch attribute + CSS (!important) because camera-controls sets touch-action:none on its element — none.
- Task 6: Ruling: phone one-finger = page scroll in overview/section (two fingers orbit), look-around in seat view; seat view can still be scrolled past via the panel below the 72dvh stage — cost: no one-finger orbit on phones in overview.
- Task 6: Ruling: camera's first placement is instant (no fly-in on page load) — faster first view, and it removed test flakiness — none.
- Task 6: Ruling: test fix — no-WebGL test taps Stalls Centre tab first (seat 7 is not in Stalls Left); swipe test uses CDP touch events (synthesizeScrollGesture does not scroll in this headless setup); tests wait for cameraSettled instead of fixed sleeps — none.
- Task 7: Ruling: production test (tests/prod, playwright.prod.config.ts, pnpm e2e:prod) passed on first run because DevTools was already gated in Task 5 — it now pins that behaviour — none.
- Task 7: Ruling: FPS step not done — headless SwiftShader FPS is meaningless; real-phone check left for the owner demo — cost: a slow phone could go unnoticed until then.
- Task 7: Ruling: landing page kept minimal; owner wants a full pitch site, which gets its own design — none.

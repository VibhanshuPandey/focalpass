# Seat View Controls, Picture and Audience (Plan 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In seat view a visitor can recline (recliners), switch the hall lighting, switch the picture between Scope and Flat, and show or hide other moviegoers; the screen shows our own picture with real masking; wheelchair spaces, companion seats and aisle seats are marked in 3D and in the grid.

**Architecture:** Pure TypeScript first (`src/venue/screen.ts`, `src/venue/accessibility.ts`, store fields), unit-tested; then scene pieces (`Screen` picture + masking shader, sliding mask curtains in `Hall`, `Audience` instanced silhouettes, accessibility markers) driven by the view store; then one seat-view control dock. Plan 2's engine (kit seats, hall, lighting, LODs, budgets) is reused, not changed.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, three 0.187, @react-three/fiber 9, drei 10, zustand 5, zod 4, Vitest, Playwright (GPU by default, `E2E_SWIFTSHADER=1` for software), Blender 5.3 headless for the picture.

**Spec:** `docs/superpowers/specs/2026-11-27-seat-hall-kit-design.md` (goals 3, 4, 5, 6, 9, 10; builder's calls "Screen and masking"). Plan 2: `docs/superpowers/plans/2026-11-27-engine-foundations.md` and its ledger.

**Out of scope (plan 4):** explicit fly-in path module, Blender seat inspector (goal 7), seat scores on the map (goal 8), `camera_check.py` copy.

## Global Constraints

- Git user "Vibhanshu Pandey" <pandeyvibhanshu007@gmail.com>, no AI co-author lines, no push, branch `phase1-cinema`.
- TypeScript strict, no `any`. Read `node_modules/next/dist/docs/` before touching Next APIs (AGENTS.md).
- Every UI change checked at desktop 1440x900 and phones 360x640, 390x664 (screenshots), UX laws named in the commit body. Desktop and phone ship together.
- Phone budget is hard: whole venue <= 150k triangles and <= 60 draw calls in any view, with the audience shown.
- Screen (spec): physical surface 16 x 7 m. Constant-height masking: Scope image 16 x 6.69 m (thin top/bottom borders), Flat image 12.95 x 7 m (side curtains close in). Transitions about 1.2 s eased, like recline and lighting.
- The picture is our own (rendered by a committed Blender script), not film footage; no downloaded or third-party images. Free tools only.
- Moviegoer silhouettes: head top 0.12 m above the seated eye (the spec's sightline head model).
- Status glow colours stay as plan 2 (available #f2efe6, selected #ffb347, sold #16181d; a previewed sold seat stays dark).
- Test hooks only when `NEXT_PUBLIC_TEST_HOOKS=1` or development.

## Review Focus

1. **Previewing a sold seat with the audience shown:** the camera sits where that seat's moviegoer would be; its silhouette must not be drawn (no view from inside a head). Test in Task 4.
2. **Seat type changes under the dock:** Recline is offered only on recliners; moving from a reclined recliner to a standard seat (or Back) leaves no "Reclined" state behind and the eye is upright. Test in Task 6.
3. **Rapid format switching:** Scope -> Flat -> Scope pressed quickly ends with the curtains open and the full-width image; no curtain stuck half-way. Test in Task 3.
4. **Wheelchair space selected** (grid or 3D): it opens a seat view at standard eye height like any seat, is announced as a wheelchair space, and no seat mesh or moviegoer is drawn in it. Test in Task 5.
5. **Worst look direction with the audience shown:** the plan-2 look-around sweep stays within 150k / 60 with silhouettes on. Test in Task 7.

---

### Task 1: State and data: format, audience, accessibility

**Files:**
- Create: `src/venue/screen.ts`, `src/venue/accessibility.ts`
- Modify: `src/state/view.ts`, `src/venue/schema.ts`, `src/venue/layout.ts`, `src/venue/venues/grand-cinema.json`
- Test: `tests/unit/screen.test.ts`, `tests/unit/accessibility.test.ts`, `tests/unit/view.test.ts`, `tests/unit/schema.test.ts`

**Interfaces:**
- Produces (`screen.ts`): `type PictureFormat = "scope" | "flat"`; `pictureRect(format, screen: Venue["screen"]): { width: number; height: number; bottom: number }` (metres, bottom above the floor); `curtainTravel(format, screen): number` (how far each side curtain moves in from its open position: 0 for Scope, (16 - 12.95) / 2 = 1.525 for grand-cinema); `ASPECT = { scope: 2.39, flat: 1.85 }`.
- Produces (schema): venue gains optional `accessibility: { wheelchair: string[]; companion: string[] }` (seat ids; default empty); validation: every id exists, no id in both lists, each wheelchair space is on a tier floor reachable without steps (`tier.baseY + rowIndex * rakeStepY === 0`), error path `accessibility.wheelchair.<i>`.
- Produces (layout): `Seat` gains `access: "wheelchair" | "companion" | null` and `aisle: boolean` (= blockStart || blockEnd).
- Produces (store): `format: PictureFormat` (default "scope"), `setFormat(f)`; `audience: boolean` (default true), `setAudience(on)`. Recline stays as plan 2.
- `grand-cinema.json`: wheelchair spaces `stalls-A-1`, `stalls-A-22` (floor level, next to the front exits); companions `stalls-A-2`, `stalls-A-21`.

- [ ] **Step 1: Write failing tests:** `screen.test.ts`: `pictureRect("scope")` = {width 16, height 16/2.39 (6.69 +-0.01), bottom = elevation + (7 - 6.69)/2}; `pictureRect("flat")` = {width 7*1.85 (12.95 +-0.01), height 7, bottom = elevation}; `curtainTravel("scope") = 0`, `curtainTravel("flat")` 1.525 +-0.01. `accessibility.test.ts` (via `parseVenue` + `layoutVenue`): A1 `access "wheelchair"`, A2 `"companion"`, F7 `null`; A5 and A6 `aisle true`, A7 false; a wheelchair id on row C fails with path `accessibility.wheelchair.0`; an unknown id fails; an id in both lists fails. `view.test.ts`: defaults scope / audience true; setters work; `back()` and seat changes keep format and audience (they are visitor preferences, unlike recline).
- [ ] **Step 2: Run** `pnpm test` - Expected: new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` - Expected: PASS.
- [ ] **Step 5: Commit** `feat(venue): picture formats, audience switch and accessibility data`

### Task 2: Our own screen picture

**Files:**
- Create: `art/screen/build_picture.py` (headless Blender), `public/pictures/screen.webp`, `art/tests/test_picture.py`
- Modify: `package.json` (script `art:picture`: `python art/build.py --picture` or a sibling runner, matching how `art:build` calls Blender), `art/run_tests.py` only if the runner needs registering

**Interfaces:**
- Produces: `/pictures/screen.webp`, 2390 x 1000 px (2.39:1), sRGB, <= 300 KB. Scope shows the whole image; Flat shows its centre 1850 x 1000 (constant height). Composition keeps the subject inside the centre 1.85:1 area.
- Content (builder's call within this): a wide, bright, readable still with a clear horizon and one subject, rendered from a scene built entirely by the script (procedural terrain/sky/sun or our own kit pieces); mean luminance 0.35-0.65 so lighting checks stay meaningful; no text, logos or real-world brands.

- [ ] **Step 1: Write failing test** `test_picture.py`: file exists; size 2390x1000; <= 300 KB; mean luminance in [0.35, 0.65]; centre 1850 px crop mean luminance within 0.1 of the full image (subject in the Flat area).
- [ ] **Step 2: Run** `python art/run_tests.py picture` - Expected: FAIL (no file).
- [ ] **Step 3: Implement** the script (start from `read_factory_settings(use_empty=True)`, as plan 1 learned); render with Cycles or EEVEE, save WebP (quality <= 85).
- [ ] **Step 4: Run** `pnpm art:picture && python art/run_tests.py picture` - Expected: PASS. Look at the image; it must read as a real cinema picture, not a test card.
- [ ] **Step 5: Commit** `feat(art): our own screen picture, rendered by script`

### Task 3: Picture on the screen, masking and curtains

**Files:**
- Modify: `src/scene/Screen.tsx`, `src/scene/HallLights.tsx`, `src/scene/hall/Hall.tsx`, `src/scene/VenueScene.tsx` (hooks), `tests/e2e/lighting.spec.ts`
- Test: `tests/e2e/screen.spec.ts`

**Interfaces:**
- Consumes: `pictureRect`, `curtainTravel`, store `format` (Task 1), `/pictures/screen.webp` (Task 2).
- Screen: same curved surface; material samples the picture inside `pictureRect(format)` (Flat crops the centre 1.85:1 of the image, Scope shows all), outside the rect the screen is unlit cloth (#0c0d10). The rect animates over 1.2 s eased between formats. HallLights keeps scaling the screen brightness (multiply the sampled colour, keep `toneMapped false`). If the picture fails to load, the screen stays plain white as in plan 2 (no crash).
- Hall: the 4 `SM_MaskCurtain` placements slide toward x = 0 by `curtainTravel(format)` (animated with the rect; same 1.2 s); nothing else moves.
- Hooks: `setFormat(f)`, `format(): { format: PictureFormat; settled: boolean }`.

- [ ] **Step 1: Write failing tests** (`screen.spec.ts`, desktop, seat view F9, lighting film): Scope - a band just inside the screen's top edge (screen top - 0.1 m, centre x) is dark (lum < 0.1) and the screen centre is bright (> 0.2); Flat - a point 0.6 m inside the left screen edge at mid height is dark (< 0.1, curtain or unlit cloth) and the top-band point is bright; rapid Scope -> Flat -> Scope (no waits) then settled -> the left-edge point is bright again (Review Focus 3). Update `lighting.spec.ts` screen-region bounds for a picture instead of white: mean in (0.12, 0.9) in every state and fewer than 2% of pixels at 255 (spec "not clipped, not near black").
- [ ] **Step 2: Run** `pnpm e2e screen lighting` - Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm e2e screen lighting hall-kit` - Expected: PASS.
- [ ] **Step 5: Screenshots** (1440, 360, 390) of F9 in Scope and Flat; **Commit** `feat(scene): our picture on the screen with Scope and Flat masking` (UX: Jakob's law - masking behaves like a real cinema).

### Task 4: Other moviegoers

**Files:**
- Create: `src/scene/audience/Audience.tsx`, `src/scene/audience/silhouette.ts`
- Modify: `src/scene/VenueScene.tsx` (mount inside the kit branch; hooks)
- Test: `tests/unit/silhouette.test.ts`, `tests/e2e/audience.spec.ts`

**Interfaces:**
- Consumes: `occupancy` (plan 2), `eyePoint(seat, 0)` (plan 2 `camera.ts`), store `audience`, `mode`, `seatId` (Task 1).
- Produces: `silhouetteGeometry(): BufferGeometry` - one seated head-and-shoulders, <= 80 triangles, origin at the eye point, head top at +0.12 m, shoulders about 0.45 m wide, nothing below -0.45 m (it sits in the seat). `Audience` draws one InstancedMesh (matte, near-black, faint rim from the screen side is fine) with one instance per sold seat except the seat currently in seat view and except wheelchair spaces; per-instance frustum culling like the hall (rebuilt only when the view changes). Hidden entirely when `audience` is false.
- Hooks: `setAudience(on)`, `audienceInstances(): { placed: number; drawn: number }` (placed = sold seats shown before culling).

- [ ] **Step 1: Write failing tests:** `silhouette.test.ts`: triangle count <= 80; bounding box max y = 0.12 (+-0.005), min y >= -0.45, width 0.40-0.50. `audience.spec.ts` (desktop): overview -> `placed` = number of sold seats; select a sold seat -> `placed` = sold - 1 and no silhouette within 0.3 m of the camera (hook `nearestSilhouette(): number` metres) (Review Focus 1); `setAudience(false)` -> `drawn` 0; back on -> restored.
- [ ] **Step 2: Run** `pnpm test silhouette` and `pnpm e2e audience` - Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both - Expected: PASS.
- [ ] **Step 5: Screenshots** (three sizes) of a seat with heads in front; **Commit** `feat(scene): other moviegoers in sold seats`

### Task 5: Accessibility markings

**Files:**
- Modify: `src/scene/seats/SeatField.tsx` (no seat in wheelchair spaces), `src/scene/VenueScene.tsx`, `src/components/SeatGrid.tsx`, `src/components/ViewBar.tsx`, `src/components/PriceLegend.tsx` (legend entries)
- Create: `src/scene/AccessMarkers.tsx`
- Test: `tests/e2e/accessibility.spec.ts`, update `tests/e2e/seats-kit.spec.ts` / `tests/prod/perf.spec.ts` counts (seats drawn = 240 - wheelchair spaces)

**Interfaces:**
- Consumes: `Seat.access`, `Seat.aisle` (Task 1).
- 3D: a wheelchair space draws no seat mesh; instead a flat floor marker (blue #2f6fdf square, 0.8 x 1.2 m, with the international wheelchair symbol drawn by code on a canvas texture, no downloaded icon) at the seat position; companion seats keep their seat and get a small blue tag on the row plaque side. Markers are one InstancedMesh per kind (2 draw calls).
- Grid: wheelchair space button shows the symbol and aria-label "<Category> Row A Seat 1, wheelchair space" (plus ", sold" when sold); companion "..., companion seat"; aisle seats get a 2 px inner edge on their aisle side and ", aisle seat" in the label. Legend gains "Wheelchair space" and "Companion seat".
- ViewBar in seat view: the hint gains "Wheelchair space" / "Companion seat" / "Aisle seat" when true.
- SeatField hook `instancesTotal()` now counts drawn seats (238).

- [ ] **Step 1: Write failing tests** (`accessibility.spec.ts`, desktop + phone-390): grid Stalls Left shows a button named /Row A Seat 1, wheelchair space/ and /Row A Seat 2, companion seat/; tapping the wheelchair space opens seat view, view bar contains "Wheelchair space", camera at standard eye height (seatPose), `hitAt` over the space returns no seat mesh, `markers()` hook = {wheelchair: 2, companion: 2} (Review Focus 4); an aisle seat (A5) label contains "aisle seat".
- [ ] **Step 2: Run** `pnpm e2e accessibility` - Expected: FAIL.
- [ ] **Step 3: Implement**; update the counts in the plan-2 specs that assumed 240 drawn seats.
- [ ] **Step 4: Run** `pnpm test && pnpm e2e` - Expected: PASS.
- [ ] **Step 5: Screenshots** (grid + 3D, three sizes); **Commit** `feat: wheelchair spaces, companion and aisle seats marked in 3D and the grid` (UX: Similarity - one blue for access across grid, legend and 3D; Postel's law - the space is selectable like any seat).

### Task 6: Seat view control dock

**Files:**
- Create: `src/components/SeatDock.tsx`
- Modify: `src/app/cinema/CinemaView.tsx` (mount above the 3D/Seats toggle, 3D seat view only), `src/components/ModeToggle.tsx` only if spacing needs it
- Test: `tests/e2e/dock.spec.ts`

**Interfaces:**
- Consumes: store `recline`/`setRecline`, `lighting`/`setLighting`, `format`/`setFormat`, `audience`/`setAudience`, `seatId`, `mode`; `Seat.seatType`.
- Layout: one row in the bottom thumb zone, directly above the 3D/Seats toggle, visible only in 3D seat view: [Recline: Upright | Reclined] (recliner seats only, first and accented - it is the signature move), [Lights: Pre-show | Trailers | Film], [Scope | Flat], [Audience on/off as a single toggle button with aria-pressed]. Segmented controls are radio groups (`role="radiogroup"`, `aria-checked`), every target >= 44 px tall. Phones 360/390: if the row is wider than the viewport it scrolls horizontally with snap, Recline and Lights first (Serial position); nothing overlaps the toggle or the view bar. Desktop: same row, centred.
- Copy: "Upright", "Reclined", "Pre-show", "Trailers", "Film", "Scope", "Flat", "Audience".

- [ ] **Step 1: Write failing tests** (`dock.spec.ts`, all three projects, real clicks/taps): in seat view of F9 the dock shows Lights, Scope/Flat, Audience and no Recline; on K4 Recline is present; tapping "Reclined" -> `backDeg(K4)` reaches -50 and the eye drops (seatPose y = seat y + 0.95); then tapping Back -> dock hidden and `recline` 0; then selecting F9 shows no Recline and the eye is at 1.15 (Review Focus 2); tapping "Film" -> `lighting().state` film; "Flat" -> `format().format` flat; "Audience" -> `audienceInstances().drawn` 0; in overview and in the grid the dock is absent; at 360x640 every dock button is fully inside the viewport after scrolling it into view and none overlaps the 3D/Seats toggle (bounding boxes).
- [ ] **Step 2: Run** `pnpm e2e dock` - Expected: FAIL.
- [ ] **Step 3: Implement** (reuse the ModeToggle visual language: rounded-full, black/55 backdrop blur, white selected).
- [ ] **Step 4: Run** `pnpm e2e` - Expected: PASS.
- [ ] **Step 5: Screenshots** at 1440x900, 360x640, 390x664 of F9 and K4 seat views; **Commit** `feat: seat view dock for recline, lights, picture format and audience` (UX laws in the body: Fitts's - bottom thumb zone, 44 px; Hick's - four controls, three choices max each; Von Restorff - Recline accented; Serial position - most used first; Jakob's - segmented controls like phone settings).

### Task 7: Budgets with the audience, docs

**Files:**
- Modify: `tests/prod/perf.spec.ts`, `TODO.md`, `AGENTS.md` (if a convention changed)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write failing tests** (`perf.spec.ts`): run the existing overview/worst-seat checks and the look-around sweep with `setAudience(true)` and `setFormat("flat")` (curtains in), asserting <= 150k tris / <= 60 calls (Review Focus 5); kit + picture bytes <= 2.3 MB (kit 2 MB cap + 300 KB picture).
- [ ] **Step 2: Run** `pnpm e2e:prod` - Expected: FAIL only where budgets break (fix by culling or lighter geometry, never by raising caps).
- [ ] **Step 3: Implement** fixes if needed; TODO.md: plan 3 status with measured numbers, next = plan 4 (fly-in path, inspector, scores).
- [ ] **Step 4: Run** `pnpm test && pnpm e2e && pnpm e2e:prod && pnpm typecheck && pnpm lint` - Expected: all PASS.
- [ ] **Step 5: Commit** `chore: plan 3 budgets with audience and Flat masking, docs`

# FocalPass Phase 1: Cinema in 3D + view from any seat

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js app that draws a ~250-seat cinema from a JSON file, lets you go overview -> section -> seat, flies the camera to that seat's eye level, and offers a 2D seat grid on phones. No backend.

**Architecture:** Pure TypeScript venue engine (`src/venue/`: schema, layout, camera maths) with no React or three.js imports, unit-tested with Vitest. A React Three Fiber scene (`src/scene/`) renders the engine's output with one InstancedMesh per tier. A small view-state store (`src/state/`) drives both the 3D scene and the 2D grid, so they always agree on the selected seat.

**Tech Stack:** Next.js 16 (App Router, latest stable; design said 15, 16 is current), React 19, TypeScript strict, Tailwind CSS 4, three 0.187, @react-three/fiber 9, @react-three/drei 10, zod, zustand, Vitest, Playwright, pnpm 10. r3f-perf + leva dev-only.

**Spec:** `docs/superpowers/specs/2026-11-25-focalpass-design.md`

## Global Constraints

- Repo `C:\Users\pande\Documents\Projects\focalpass`, branch `main`, git user "Vibhanshu Pandey" <pandeyvibhanshu007@gmail.com>. No AI co-author or attribution lines in commits. No remote, no push.
- TypeScript `strict: true`, no `any` (eslint `@typescript-eslint/no-explicit-any: error`).
- Eye height 1.15 m above the seat; look-at = screen centre; FOV 70 deg.
- Seat tap targets at least 44 x 44 CSS px in the 2D grid.
- One InstancedMesh per tier: draw calls for seats = number of tiers.
- Camera moves are eased, never snapped (except reduced motion, see Review Focus).
- The 3D canvas never traps vertical page scroll on phones.
- Every UI task: check desktop 1440x900 and phones 360x640, 390x664 before commit; name the UX law behind each UI decision in the commit body.
- r3f-perf and leva load only when `process.env.NODE_ENV === "development"`.
- Clean look: plain shapes, lighting, colour by price category. No textures, crowds or video.

## Review Focus

1. **No WebGL** (old phone, blocked GPU): the page shows the 2D grid with a one-line note instead of a blank canvas. Test in Task 6.
2. **Tapping another seat or Back during a fly-in:** the camera retargets smoothly from where it is; no jump, no stuck state. Test in Task 5.
3. **Rotating the phone / resizing mid-view:** the seat view stays on the same seat and the canvas resizes. Test in Task 6.
4. **prefers-reduced-motion:** the camera jumps to the seat with no fly animation. Test in Task 5.
5. **Bad venue JSON** (duplicate row labels, aisle index past seat count): a clear validation error naming the field, not a broken scene. Test in Task 2.

---

### Task 1: Scaffold the repo

**Files:**
- Create: whole Next.js app via `pnpm create next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --no-turbopack` (in the existing folder; keep `docs/`)
- Create: `AGENTS.md`, `vitest.config.ts`, `playwright.config.ts`, `tests/unit/smoke.test.ts`, `tests/e2e/home.spec.ts`
- Modify: `package.json` scripts, `eslint.config.mjs`, `.gitignore`

- [ ] **Step 1:** `git init -b main`, set local user.name/user.email as above.
- [ ] **Step 2:** Scaffold Next.js; add deps `three @react-three/fiber @react-three/drei zod zustand`, dev deps `@types/three vitest playwright @playwright/test r3f-perf leva`. Run `pnpm exec playwright install chromium`.
- [ ] **Step 3:** Scripts: `test` = `vitest run`, `e2e` = `playwright test`, `typecheck` = `tsc --noEmit`. Playwright projects: `desktop` 1440x900, `phone-360` 360x640, `phone-390` 390x664 (hasTouch, isMobile); webServer `pnpm dev` on port 3100.
- [ ] **Step 4:** `AGENTS.md`: the Global Constraints above, verbatim.
- [ ] **Step 5:** Smoke tests: `expect(1 + 1).toBe(2)`; e2e: `/` returns 200 and has an `h1` "FocalPass".
- [ ] **Step 6:** Run `pnpm test && pnpm typecheck && pnpm lint && pnpm e2e`. Expected: all pass on the three projects.
- [ ] **Step 7:** Commit `chore: scaffold FocalPass`.

### Task 2: Venue schema + the cinema JSON

**Files:**
- Create: `src/venue/schema.ts`, `src/venue/venues/grand-cinema.json`, `tests/unit/schema.test.ts`

**Interfaces:**
- Produces: `type Venue`, `type Tier`, `type Row`, `parseVenue(data: unknown): Venue` (throws `VenueError` with `.path: string`).

Venue shape (zod), from the spec:
`{ id, name, type: "cinema", screen: { width, height, curveRadius, elevation }, categories: Record<string, { color: string; price: number }>, tiers: [{ id, name, baseY, baseZ, rakeStepY, rowSpacingZ, curveRadius, seatSpacingX, rows: [{ label, seats, aisles: number[], category }] }] }`. Units metres; z grows away from the screen. Prices move to categories (rows reference a category key) so events can override them later.

- [ ] **Step 1: Failing tests** in `schema.test.ts`:
  - `parses grand-cinema`: `parseVenue(json)` succeeds; total seats between 230 and 270.
  - `rejects duplicate row label`: throws, `err.path === "tiers.0.rows.1.label"`.
  - `rejects aisle past end`: row with `seats: 10, aisles: [12]` throws, path ends `.aisles.0`.
  - `rejects unknown category`: path ends `.category`.
- [ ] **Step 2:** Run `pnpm test schema`, expect FAIL (module missing).
- [ ] **Step 3:** Implement schema with zod + `superRefine` for the cross-field rules. Write `grand-cinema.json`: screen 16 x 7, curve 22, elevation 1.2; tier "Stalls" rows A-J (Silver A-D, Gold E-J), tier "Recliners" rows K-L raised 1.0 m behind; aisles giving left/centre/right blocks; ~250 seats.
- [ ] **Step 4:** Run, expect PASS. Commit `feat(venue): schema and Grand Cinema`.

### Task 3: Layout engine

**Files:**
- Create: `src/venue/layout.ts`, `tests/unit/layout.test.ts`

**Interfaces:**
- Consumes: `Venue`.
- Produces: `type Seat = { id: string; tierId: string; row: string; number: number; category: string; position: [number, number, number]; rotationY: number; sectionId: string }`, `type Section = { id: string; tierId: string; label: string; seatIds: string[]; center: [number,number,number] }`, `layoutVenue(v: Venue): { seats: Seat[]; sections: Section[] }`.

Rules: seat id `${tierId}-${row}-${number}` (stable, 1-based, numbering skips no numbers at aisles). Row r of a tier sits at `y = baseY + r*rakeStepY`, `z = baseZ + r*rowSpacingZ`. Seats lie on an arc of radius `curveRadius + r*rowSpacingZ` centred on the screen axis, spaced `seatSpacingX` along the arc, with one extra spacing per aisle; each seat's `rotationY` faces the screen centre. Sections = blocks between aisles per tier (e.g. "Stalls Left").

- [ ] **Step 1: Failing tests:** seat count equals schema total; ids unique and match pattern; every back row's y > the row in front; seats symmetric about x=0 within 1e-6 for symmetric rows; gap at an aisle > 1.5 x seatSpacingX; every seat in exactly one section; each seat's rotationY points within 1 deg of the screen centre.
- [ ] **Step 2:** Run, expect FAIL.
- [ ] **Step 3:** Implement `layoutVenue`.
- [ ] **Step 4:** Run, expect PASS. Commit `feat(venue): procedural seat layout`.

### Task 4: Camera maths

**Files:**
- Create: `src/venue/camera.ts`, `tests/unit/camera.test.ts`

**Interfaces:**
- Produces: `type CameraPose = { position: [number,number,number]; target: [number,number,number]; fov: number }`, `overviewPose(v: Venue, layout): CameraPose`, `sectionPose(section: Section, v: Venue): CameraPose`, `seatPose(seat: Seat, v: Venue): CameraPose`. Constants `EYE_HEIGHT = 1.15`, `SEAT_FOV = 70`.

- [ ] **Step 1: Failing tests:** `seatPose` position = seat + (0, 1.15, 0); target = screen centre `(0, elevation + height/2, 0)`; fov 70. `overviewPose` sees all seats: every seat projects inside the frustum (use three's `PerspectiveCamera` + `Frustum` in the test). `sectionPose` frames all seats of that section.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** PASS. Commit `feat(venue): camera poses`.

### Task 5: 3D scene, picking and fly-in

**Files:**
- Create: `src/state/view.ts`, `src/scene/VenueScene.tsx`, `src/scene/SeatInstances.tsx`, `src/scene/Screen.tsx`, `src/scene/CameraRig.tsx`, `src/scene/DevTools.tsx`, `src/app/cinema/page.tsx`, `src/components/ViewBar.tsx`, `tests/unit/view.test.ts`, `tests/e2e/cinema-3d.spec.ts`

**Interfaces:**
- Consumes: `layoutVenue`, `overviewPose/sectionPose/seatPose`.
- Produces: zustand store `useView` with `{ mode: "overview" | "section" | "seat"; sectionId?: string; seatId?: string; selectSection(id): void; selectSeat(id): void; back(): void }`. Dev/test hook: `window.__focalpass = { view: () => state, selectSeat(id), drawCalls: () => number }` only when `NEXT_PUBLIC_TEST_HOOKS=1` or dev.

Scene: `<Canvas>` with `dpr={[1, 2]}`, ambient + one directional light, curved screen mesh (emissive white), floor + stepped risers per row, one `InstancedMesh` per tier coloured per instance by category. `CameraRig` uses drei `CameraControls` and `setLookAt(..., true)` for eased moves; reduced motion -> `false` (jump). Overview: tap a section's seats -> section mode. Section mode: tap a seat (instanceId -> seat id) -> seat mode. `ViewBar` shows "Back" and the selected seat ("Gold · Row F · Seat 7"). Back: seat -> section -> overview. In overview/section, orbit limited (no flipping under the floor: `maxPolarAngle` ~ 80 deg, distance clamped). Seat mode: look around only (truck/dolly disabled).

- [ ] **Step 1: Failing unit tests (view.test.ts):** overview -> selectSection -> mode "section"; selectSeat from section -> "seat" with seatId; selectSeat from overview also works (sets its sectionId); back from seat -> section, from section -> overview, from overview stays overview; selectSeat while already in seat mode switches seatId.
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement store. **Step 4:** PASS.
- [ ] **Step 5: Failing e2e (desktop project, NEXT_PUBLIC_TEST_HOOKS=1):** `/cinema` shows a canvas, no console errors; `drawCalls` for seats equals 2 (tiers); `__focalpass.selectSeat("stalls-F-7")` -> ViewBar reads "Row F · Seat 7" and after 2 s the camera is within 0.05 m of `seatPose`; calling `selectSeat("stalls-A-1")` 300 ms into a fly-in ends at A-1's pose (Review Focus 2); with `page.emulateMedia({ reducedMotion: "reduce" })` the camera is at the pose within 100 ms (Review Focus 4); Back twice returns to overview.
- [ ] **Step 6:** Implement scene components and page until e2e passes. Real mouse check: clicking a section then a seat works (screenshot desktop overview, section, seat).
- [ ] **Step 7:** Commit `feat(scene): cinema 3D with seat fly-in` (body: Hick's law for overview->section->seat, Fitts for section zoom before seat pick, Doherty for eased <1 s fly-in).

### Task 6: Phones: 2D grid, toggle, no scroll trap, no-WebGL fallback

**Files:**
- Create: `src/components/SeatGrid.tsx`, `src/components/ModeToggle.tsx`, `src/lib/webgl.ts`, `tests/e2e/cinema-phone.spec.ts`
- Modify: `src/app/cinema/page.tsx`

**Interfaces:**
- Consumes: `useView`, layout.
- Produces: `hasWebGL(): boolean`.

Layout: below md the page is 3D section view plus a floating "3D / Seats" toggle near the bottom (thumb reach, Fitts). The grid shows one section at a time with section tabs; seats are 44 px buttons labelled `aria-label="Gold Row F Seat 7"`, coloured by category, screen bar at top (Jakob: matches BookMyShow). Tapping a grid seat calls `selectSeat` and switches to 3D seat view. Canvas gets `touch-action: pan-y` in overview and is not full-height on phones (leaves page scroll room); one-finger drag scrolls, two-finger rotates. Desktop shows the 3D view only (grid reachable via the same toggle).

- [ ] **Step 1: Failing e2e (phone-360, phone-390):** toggle visible; grid seat buttons' bounding boxes >= 44 x 44; tapping "Gold Row F Seat 7" shows ViewBar "Row F · Seat 7" in 3D mode; a vertical swipe over the canvas in overview scrolls the page (`window.scrollY` changes); rotating the viewport 390x664 -> 664x390 in seat mode keeps the same seat and canvas size matches the new viewport (Review Focus 3); with WebGL disabled (`--disable-gpu --disable-webgl` launch args project, or stub `getContext` returning null) the grid shows with "3D view is not available on this device" (Review Focus 1); no horizontal overflow (`scrollWidth <= innerWidth`).
- [ ] **Step 2:** Run, FAIL. **Step 3:** Implement. **Step 4:** PASS on both phone projects and desktop.
- [ ] **Step 5:** Screenshots at 360x640, 390x664, 1440x900. Commit `feat(phone): 2D seat grid and 3D/Seats toggle` (body: Fitts 44 px + thumb-zone toggle, Jakob grid, Hick one section at a time).

### Task 7: Landing page, dev tools, performance check

**Files:**
- Modify: `src/app/page.tsx`, `src/scene/DevTools.tsx`
- Create: `tests/e2e/perf.spec.ts`

Landing: title "FocalPass", one line "See the view from your seat before you book.", one primary button "Open the cinema" -> `/cinema` (Hick: one action). DevTools mounts `<Perf />` and leva only in development.

- [ ] **Step 1: Failing e2e:** landing button goes to `/cinema`; production build (`pnpm build && pnpm start`) page has no `r3f-perf` or `leva` DOM; seat draw calls = 2 after visiting every section.
- [ ] **Step 2:** Implement. **Step 3:** `pnpm test && pnpm typecheck && pnpm lint && pnpm build && pnpm e2e` all pass.
- [ ] **Step 4:** Manual FPS read from r3f-perf in dev on desktop and with 4x CPU throttle at 390 px; record numbers in commit body. Commit `feat: landing page and perf checks`.
- [ ] **Step 5:** Show the owner: desktop + both phone sizes running, screenshots. Phase 1 done; push only if asked.

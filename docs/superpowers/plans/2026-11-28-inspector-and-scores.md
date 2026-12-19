# Fly-in Path, Seat Inspector and Seat Scores (Plan 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: written 2026-11-28; executed 2026-12-01 after the owner said go.** Deviations are rulings in the ledger (.superpowers/sdd/2026-11-28-inspector-and-scores/progress.md).

**Goal:** Every seat's view is checked by numbers before a visitor sees it: a Blender inspector (headless, all seats or one) reports sightline, viewing angles, clearance, the fly-in camera's physics and lighting, renders the view upright and reclined, and turns the numbers into 0-100 seat scores that the site shows on the seat map.

**Architecture:** The TypeScript engine stays the one source of positions: a shared fly-in path module drives the site camera and is sampled into the layout export; the Blender side only reads `art/out/layout/<venue>.json`. Geometry checks are pure Python over that JSON (unit-testable outside Blender); physical checks (clearance ray casts, camera path, renders) run in headless Blender on a review hall rebuilt from the same JSON. Scores are written to `src/venue/scores/<venue>.json`, committed, and read by the site; `pnpm build` never runs Blender.

**Tech Stack:** TypeScript (Next.js 16, R3F 9, three 0.187, Vitest, Playwright on the GPU), Python 3 + Blender 5.3 headless (`art/run_tests.py` harness), the existing `pnpm export:layout`.

**Spec:** `docs/superpowers/specs/2026-11-27-seat-hall-kit-design.md` (goals 7, 8; "Seat inspector checks" table; builder's calls "Inspector occupancy", "One source of seat positions", "Score formula", "Fly-in"). Plans 2 and 3 and their ledgers.

## Global Constraints

- Git user "Vibhanshu Pandey" <pandeyvibhanshu007@gmail.com>, no AI co-author lines, no push, branch `phase1-cinema`.
- Inspector checks and pass marks exactly as the spec table: C-value >= 60 mm (good >= 90 mm), head top 0.12 m above the eye of the person in front; vertical angle to the screen top <= 35 deg; horizontal angle flagged < 30 deg and > 60 deg; off-centre angle flagged > 30 deg; clearance camera to seat back, armrests, headrest >= 0.25 m; footrest walkway >= 0.30 m; camera path: no speed, acceleration, zoom or clearance failure; lighting: screen region not clipped, not near black, per lighting state.
- Worst-case occupancy: the seat in front is occupied by an upright person, for upright and reclined viewers (builder's call).
- Score formula (spec): 0-100 = C-value 40% + vertical angle 20% + horizontal angle closeness to 45 deg 20% + off-centre angle 20%; ranked within category and across the venue; scores use Scope.
- `camera_check.py` is copied into `art/tools/` so the repo rebuilds without the global skill.
- The inspector never re-implements layout: it reads the export. `art/kit/vignette.py` is rebuilt from the export too (this removes plan 2's stale aisles and rake).
- Every UI change checked at 1440x900, 360x640, 390x664; UX laws named in the commit body.
- Claims the inspector cannot back with numbers are not shown on the site (spec anti-goal).

## Review Focus

1. **Front rows fail the spec honestly:** Row F is about 11 m from a 16 m screen (horizontal angle about 72 deg, owner kept immersive front rows); the inspector must flag them "too close" and their scores must drop, not be clamped to look good. Test in Task 3.
2. **Wheelchair spaces and recliners:** a wheelchair space is inspected at its eye point with no seat; recliners are inspected upright and reclined and the score uses the upright view. Test in Task 3.
3. **Scores file missing or stale** (venue changed since the last inspector run): the site still works, shows no scores, and a unit test fails the build check when `scores.venueHash` does not match the venue. Test in Task 5.
4. **Fly-in on a phone (9:19.5) and on a slow frame:** the site camera follows the same sampled path as the inspector within 5 cm, and a long frame skips ahead in time instead of slowing the flight. Test in Task 1.
5. **Ties and rounding in rankings:** equal scores share a rank; "best view in Gold" appears only for the top-ranked seat(s) of that category. Test in Task 4.

---

### Task 1: Fly-in path (shared, sampled)

**Files:**
- Create: `src/venue/flyPath.ts`
- Modify: `src/scene/CameraRig.tsx` (seat fly-ins follow the path; look-around and overview/section moves keep camera-controls damping), `scripts/export-layout.ts` (adds `flyIns`)
- Test: `tests/unit/flyPath.test.ts`, `tests/e2e/flypath.spec.ts`

**Interfaces:**
- Produces: `type FlyPath = { duration: number; at(t: number): CameraPose }` and `flyPath(from: CameraPose, to: CameraPose): FlyPath` - position on a quadratic Bezier whose control point is above both ends (clears every row by >= 1 m), target and fov eased with the same smootherstep, duration chosen so speed <= 8 m/s and acceleration <= 3 m/s^2 (camera_check "cablecam" limits), at least 1.2 s.
- Produces: `sampleFlyPath(p: FlyPath, fps = 30): { t: number; position: Vec3; target: Vec3; fov: number }[]`.
- Export: `flyIns: { [seatId]: { desktop: Sample[]; phone: Sample[] } }` from the overview pose at aspects 16/9 and 9/19.5.

- [ ] **Step 1: Write failing tests:** `flyPath.test.ts` (grand-cinema, overview -> every seat, both aspects): `at(0)` = from, `at(duration)` = to (1e-6); sampled at 60 fps, max speed <= 8 and max acceleration <= 3; minimum height above the highest row floor under the path >= 1.0 m except in the last 0.4 s; fov monotone. `flypath.spec.ts` (desktop and phone-390): during a fly-in to F7 the camera position read every 100 ms matches `at(elapsed)` within 0.05 m; a 500 ms main-thread stall mid-flight does not lengthen the flight by more than 100 ms (Review Focus 4).
- [ ] **Step 2: Run** `pnpm test flyPath` and `pnpm e2e flypath` - Expected: FAIL.
- [ ] **Step 3: Implement**; CameraRig drives the camera with `controls.setLookAt(..., false)` each frame from `at(now - start)` (wall clock), then hands back to camera-controls at the end.
- [ ] **Step 4: Run** `pnpm test && pnpm e2e` - Expected: PASS (phase-1 fly-in tests still pass).
- [ ] **Step 5: Commit** `feat: explicit fly-in path shared by the site and the inspector`

### Task 2: Review hall from the export, camera_check in the repo

**Files:**
- Modify: `art/kit/vignette.py` (read `art/out/layout/grand-cinema.json`: seats, eye points, hall placements, bands, flights; delete its own `layout()`)
- Create: `art/tools/camera_check.py` (copy of the film-shot-language script, header noting its origin)
- Test: `art/tests/test_vignette_from_layout.py`, `art/tests/test_camera_check.py`

**Interfaces:**
- Consumes: the export (plan 2 Task 2, plus `flyIns` from Task 1).
- Produces: `build_vignette(layout_path) -> dict` with the same objects and cameras as today; `camera_check.run(camera, rig, start, end, clearance, ignore) -> dict` unchanged.

- [ ] **Step 1: Write failing tests:** every seat object in the hall sits within 1 mm of the exported seat position (engine -> Blender axes: X = -x, Y = z, Z = y); seat count = exported seats minus wheelchair spaces; hall module object counts = exported placement counts; `camera_check` flags a synthetic camera that moves 10 m in one frame (speed) and passes one that is still.
- [ ] **Step 2: Run** `python art/run_tests.py vignette_from_layout camera_check` - Expected: FAIL.
- [ ] **Step 3: Implement**; `pnpm export:layout` must run first (the test runner calls it if the file is missing or older than the venue JSON).
- [ ] **Step 4: Run** `python art/run_tests.py` - Expected: ALL PASS (plan 1 tests included).
- [ ] **Step 5: Commit** `feat(art): review hall built from the layout export; camera_check in the repo`

### Task 3: Seat inspector

**Files:**
- Create: `art/inspector/geometry.py` (pure Python), `art/inspector/inspect.py` (Blender), `art/inspect.py` (host CLI), `package.json` script `inspect`
- Test: `art/tests/test_inspector_geometry.py`, `art/tests/test_inspector.py`

**Interfaces:**
- Produces (`geometry.py`): `c_value(eye, front_eye, screen_bottom) -> mm`, `vertical_angle(eye, screen) -> deg`, `horizontal_angle(eye, screen) -> deg`, `off_centre(eye, screen) -> deg`, `footrest_walkway(seat, seat_in_front, kit) -> m`; `inspect_seat(layout, seat_id, recline) -> SeatReport` (plain dict: the values, pass/flag per spec check).
- Produces (Blender): clearance ray casts from the eye (>= 0.25 m to any seat part), `camera_check` on the exported fly-in (desktop and phone), mean screen luminance in a render per lighting state (not clipped: < 2% pixels at 1.0; not near black: mean > 0.12), optional PNG render per seat upright/reclined.
- CLI: `pnpm inspect` (all seats, no renders) -> `art/out/inspector/<venue>/<seat>.json` + `summary.json` + `summary.csv`; `pnpm inspect --seat stalls-F-9 --render`.

- [ ] **Step 1: Write failing tests:** `test_inspector_geometry.py` (runs in plain Python too): a hand-built two-row case with a known C-value (eye 1.15 m, front eye 1.0 m below the eye line case = 150 mm); grand-cinema F9 horizontal angle 70-75 deg and flagged "too close" (Review Focus 1); L5 upright vs reclined both reported, score input = upright (Review Focus 2); a wheelchair space (A1) inspected at its eye point with no seat; every seat's report has every spec check. `test_inspector.py` (Blender): clearance >= 0.25 m for F9 upright and K4 reclined; the F9 fly-in passes camera_check; film-state screen luminance in (0.12, 0.9).
- [ ] **Step 2: Run** `python art/run_tests.py inspector` - Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm inspect` (expected about 5-15 min headless without renders) and `python art/run_tests.py inspector` - Expected: PASS; summary lists every seat; flagged seats are listed, not hidden.
- [ ] **Step 5: Commit** `feat(art): seat inspector over every seat, upright and reclined` (summary outputs stay in git-ignored art/out).

### Task 4: Seat scores

**Files:**
- Create: `art/inspector/scores.py`, `src/venue/scores/grand-cinema.json` (generated, committed), `src/venue/scores.ts`
- Test: `art/tests/test_scores.py`, `tests/unit/scores.test.ts`

**Interfaces:**
- Produces (`scores.py`): `score(report) -> int 0..100` with the spec weights; piecewise-linear part scores: C-value 0 at <= 0 mm, 60 at 60 mm, 100 at >= 120 mm; vertical angle 100 at <= 25 deg, 0 at >= 45 deg; horizontal angle 100 at 45 deg, 0 at <= 20 deg and >= 80 deg; off-centre 100 at 0 deg, 0 at >= 40 deg. `write_scores(summary, venue_json) -> {venue, venueHash, formula, seats: {[id]: {score, rankInCategory, rankInVenue, flags: string[]}}}` (equal scores share a rank).
- Produces (`scores.ts`): `loadScores(venue): Scores | null` (null when the file is missing or `venueHash` differs: sha-1 of the canonical venue JSON), `bestInCategory(scores, category): string[]`.

- [ ] **Step 1: Write failing tests:** `test_scores.py`: weights sum to 1; a perfect report scores 100; F9 scores below the best Gold seat (Review Focus 1); two equal reports share a rank (Review Focus 5). `scores.test.ts`: committed file loads for grand-cinema; a changed venue (any seat moved) -> `loadScores` null; `bestInCategory("gold")` returns all seats tied at rank 1.
- [ ] **Step 2: Run** both - Expected: FAIL.
- [ ] **Step 3: Implement**; `pnpm inspect` ends by writing the scores file.
- [ ] **Step 4: Run** `pnpm inspect && pnpm test && python art/run_tests.py scores` - Expected: PASS.
- [ ] **Step 5: Commit** `feat: seat scores from the inspector`

### Task 5: Scores on the seat map

**Files:**
- Modify: `src/components/SeatGrid.tsx`, `src/components/ViewBar.tsx`, `src/app/cinema/CinemaView.tsx`
- Test: `tests/e2e/scores.spec.ts`

**Interfaces:**
- Consumes: `loadScores`, `bestInCategory` (Task 4).
- Grid: each seat button's label gains ", view score N"; the best seat(s) in each category get a small star badge and ", best view in <Category>"; a "Best views" toggle chip above the grid dims every seat outside the top 10% (one tap, no extra screen).
- View bar in seat view: "View score N" and any spec flag in plain words ("Very close to the screen", "Head in front may block the bottom of the screen").
- No scores file (or stale): nothing about scores is shown (Review Focus 3).

- [ ] **Step 1: Write failing tests** (all three projects): Gold best seat has the star and "best view in Gold"; F9's view bar says "Very close to the screen"; with `page.route("**/scores/**")` irrelevant (static import) use a test hook that drops scores -> no score text anywhere.
- [ ] **Step 2: Run** `pnpm e2e scores` - Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm test && pnpm e2e` - Expected: PASS.
- [ ] **Step 5: Screenshots** (three sizes); **Commit** `feat: seat scores on the seat map` (UX: Von Restorff - one star per category; Hick's - one "Best views" toggle; Pareto - the top 10% is what most visitors want).

### Task 6: Docs and budgets

- [ ] **Step 1:** `pnpm test && pnpm e2e && pnpm e2e:prod && pnpm typecheck && pnpm lint && python art/run_tests.py` - Expected: all PASS (budgets unchanged: no new meshes in this plan).
- [ ] **Step 2:** TODO.md: plan 4 status, how to re-run `pnpm inspect` after a venue change, measured inspector runtime; AGENTS.md: "scores come from `pnpm inspect`; commit the scores file after any venue change".
- [ ] **Step 3: Commit** `docs: inspector and scores workflow`

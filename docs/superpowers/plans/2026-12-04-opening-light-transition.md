# Opening v3 (one unbroken shot led by the light) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the cut-to-black and white wash after the projector reveal with one continuous camera move that follows the lamp's light out of the lens, through the port, into the live hall, with letterbox bars that open as it enters the hall.

**Architecture:** The rendered film grows to 4.3 s (103 frames): one camera from the reel (f1) to the port pose (f96, t = 4.0 s, the seam) and on along the live ride for 0.3 s of overlap. The page starts the live ride at 4.0 s with a start speed that matches the film, crossfades the video out over the overlap, and only falls back to the white bloom if the live scene is not ready. The hall seen through the port is the real venue (`art/kit/vignette.py`), so the crossfade matches.

**Tech Stack:** Blender 5.3 bpy (headless via `art/build.py --opening`), EEVEE, ffmpeg, Next.js/React/TypeScript, three.js scene (existing), vitest, Playwright, Python harness `art/run_tests.py`.

**Spec:** `docs/superpowers/specs/2026-12-04-opening-light-transition-design.md` (on top of `2026-12-04-opening-reel-design.md` and `2026-12-03-opening-design.md`).

## Global Constraints

- Total 10 s from the press. Beats (seconds): lightsOff 2.0, strike 2.5, portIn 3.6, seam 4.0, rideEnd 8.0, titleOn 8.0, end 10.0. Overlap 0.3 s. HOLD_MAX stays 1.5.
- 24 fps film: frame f shows t = (f - 1) / 24; seam frame 97 = exactly `opening.portPose` (position < 1 mm, aim < 0.1 deg, vfov = pose fov); frames 98-103 follow the exported live ride samples (position < 2 cm).
- No cut and no white in the normal path. White bloom only in the fallbacks (scene late > hold, no WebGL, scene failed), as today.
- Letterbox: desktop/landscape window 2.39:1, portrait window 1:1; bars open over portIn..seam + 0.2 (3.6-4.2 s), eased; bars are page elements over both video and live scene.
- Shot 1 (f1-48) stays as v2 (reel face-on, crane limits). The camera after f48 never comes to rest and never stares at a wall.
- Video files <= 1.5 MB each, posters <= 150 KB. Free/CC0 audio only (no new download needed).
- Desktop and phone ship together; check 360x640, 390x664 and desktop. Commits: no Claude co-author trailer; do not push.

## Review Focus

1. **Brightness/colour pop at the crossfade:** mean luma of the live frame at ride t = 0.15 s within 30 % of the video frame at the same story time. Test: `seam luma matches` in `tests/e2e/opening-seam.spec.ts` (Task 4).
2. **Speed hitch at the seam:** live camera speed in the first 0.1 s of the ride within 25 % of the film's speed over f90-96. Test: `ride starts at the film's speed` (Task 1 unit) + film side `test_arrives_at_port_moving` (Task 3).
3. **Camera clips the port edges or the projector on the way out:** clearance 0.05 m f48-103. Test: `test_cameras_move_like_rigs` (Task 3).
4. **Bars cover Start/Skip/Mute on a phone:** controls stay clickable and visible over the bars at 360x640. Test: existing gate tests + `bars never hide the controls` (Task 4).
5. **Slow scene:** live not ready at 4.0 s → bloom hold up to 1.5 s, bars already open, then ride. Test: existing `a slow scene holds the bloom at most 1.5 s` kept green (Task 4).

---

### Task 1: Beats, bars curve, ride start speed (TypeScript)

**Files:**
- Modify: `src/opening/timeline.ts`, `src/venue/beamRide.ts`, `scripts/export-layout.ts` (export `opening.startSpeed`, `opening.overlap`)
- Test: `tests/unit/timeline.test.ts`, `tests/unit/beamRide.test.ts`
- Regenerate: `pnpm export:layout`

**Interfaces:**
- Produces: `BEATS = { lightsOff: 2.0, strike: 2.5, portIn: 3.6, seam: 4.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 }`; `OVERLAP = 0.3`; `VIDEO_SECONDS = BEATS.seam + OVERLAP`; `barsAt(story: number): number` (1 = closed letterbox, 0 = full screen); `RIDE_START_SPEED = 1.0` (m/s, exported from beamRide.ts); `beamRide(venue, seat)` unchanged signature, now starts at RIDE_START_SPEED.

- [ ] **Step 1: Failing tests**
  - timeline: `expect(BEATS).toEqual({ lightsOff: 2.0, strike: 2.5, portIn: 3.6, seam: 4.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 })`; `expect(VIDEO_SECONDS).toBeCloseTo(4.3)`; `barsAt(0) === 1`, `barsAt(3.59) === 1`, `barsAt(4.2) === 0`, `barsAt(9) === 0`, `barsAt(-1) === 1` (gate), monotone non-increasing on 3.6..4.2 sampled every 0.01; `phaseAt(3.9) === "film"`, `phaseAt(4.0) === "ride"`. `filmCheck` leaves the last 0.1 s of VIDEO_SECONDS alone (existing test, new constant).
  - beamRide: duration `BEATS.rideEnd - BEATS.seam` (4); `test("ride starts at the film's speed")`: distance(at(0), at(0.05)) / 0.05 within 25 % of `RIDE_START_SPEED`; at(0) equals portPose; at(duration) equals the seat pose; camera speed never negative along the curve (monotone arc length, sample 200 steps); existing end-pose tests stay.
- [ ] **Step 2: Run** `pnpm test -- timeline beamRide`: FAIL on the new values.
- [ ] **Step 3: Implement.** `barsAt`: 1 before portIn, smootherstep down to 0 at seam + 0.2. beamRide easing: replace smootherstep with a quintic Hermite `k(u)` with k(0)=0, k'(0)=a, k''(0)=0, k(1)=1, k'(1)=0, k''(1)=0 where `a = RIDE_START_SPEED * duration / L`, L = the curve's arc length (sample it once); clamp a to [0, 1.8] so k stays monotone.
- [ ] **Step 4: Run** `pnpm test` and `pnpm export:layout`: PASS; layout JSON has `opening.beats.seam === 4`, `opening.startSpeed === 1`, `opening.overlap === 0.3`.
- [ ] **Step 5: Commit** `feat(opening): v3 beats, letterbox curve, ride starts moving`.

### Task 2: Sound on the new beats

**Files:** Modify `src/opening/audio.ts`, `art/opening/build_audio.py`, `art/opening/SOUNDS.md`; Test `tests/unit/openingAudio.test.ts`, `art/tests/test_opening_audio.py`.

**Interfaces:**
- Produces: `LAYERS = ["reel", "lightsoff", "strike", "hum", "note", "room"]`, `SCHEDULE = { reel: 0, lightsoff: 2.0, strike: 2.5, hum: 2.5, note: 4.0, room: 4.0 }` (TS and Python identical).

- [ ] **Step 1: Failing tests:** SCHEDULE equality above; `start(10)` starts lightsoff at 12, strike/hum at 12.5, note/room at 14; Python: `lightsoff` exists in both formats, duration <= 0.4 s, starts with a transient (same check as `test_reel_starts_with_click`); reel duration 2.4-2.6 s; mix LUFS test unchanged.
- [ ] **Step 2: Run** `pnpm test -- openingAudio` and `python art/run_tests.py opening_audio`: FAIL.
- [ ] **Step 3: Implement.** `lightsoff` = the BigSoundBank switch click (reel source 0.01-0.31 s, 5 ms fade-in, 0.15 s fade-out). Reel layer: 2.5 s from 0.01, fade-out 1.9-2.5 s so only a faint tick remains in the silence beat. Fix the deferred minor: reel fade-in 0.005 s (keeps the click's snap). HUM_UNTIL becomes 6.0 in Python (mirror of the ride's fall-away).
- [ ] **Step 4: Rebuild + run:** `pnpm art:audio`, `pnpm test`, `python art/run_tests.py opening_audio`: PASS.
- [ ] **Step 5: Commit** `feat(opening): v3 sound beats - lights-off click, strike at 2.5`.

### Task 3: The unbroken shot (Blender)

**Files:**
- Modify: `art/opening/build_opening.py` (frames, one camera, lights, no white bloom, real hall), `art/opening/projector.py` (lamphouse light leaks), `art/opening/booth.py` only if the port/back wall clashes with the vignette hall
- Test: `art/tests/test_opening_shots.py`, `art/tests/test_opening_projector.py`
- Regenerate: `pnpm art:opening` (public/opening videos + posters)

**Interfaces:**
- Consumes: layout export `opening.portPose`, `opening.ride` (samples {t, position, target, fov}), `opening.beats`, `opening.startSpeed` (Task 1).
- Produces: `FRAMES = 103`, `SEAM_F = 97`, `LIGHTS_OFF_F = 49`, `STRIKE_F = 61`, `PORT_IN_F = 87`; `R["cams"][aspect] = (cam,)` — one camera per aspect; `P["leaks"]: list[Object]` (emissive lamphouse seam/vent strips).

Move (spec): f1-48 as v2 but without coming to rest at f48 (keep its speed into the next segment). f48-60 drift on round the operator side toward the front of the lens in near-dark (work light off at f49, faint port spill only). f61 strike: leaks flicker on first (f61-64), lens glow follows. f61-86 the camera comes round in front of the projector, beside and above the beam (never on the beam between lens and wall, never facing the booth wall at < 1.5 m), converging onto the beam axis as the beam reaches the port. f87-96 through the port (port edges sweep the frame) and arrive on portPose at f97 moving along the beam at `startSpeed`. f98-103 follow `opening.ride` (interpolate samples at t = (f - 97) / 24). Exposure: no white ramp; the strike brightens naturally. The hall through the port: `vignette.build_vignette(...)` with `set_lighting("film")` and the dark screen, replacing `_far_hall`.

- [ ] **Step 1: Failing tests**
  - projector: `test_lamphouse_leaks_light_on_strike`: `P["leaks"]` non-empty; their emission strength 0 at f60, > 0 at f62.
  - shots (replace `test_timeline`, `test_last_frame_is_the_live_opening_pose`, `test_lamp_strikes_at_56`, `test_pull_back_joins_beam`, the white-luma part of `test_outputs`):
    ```python
    def test_timeline():
        assert (SC.render.fps, SC.frame_start, SC.frame_end) == (24, 1, 103)
        assert (B.SEAM_F, B.LIGHTS_OFF_F, B.STRIKE_F, B.PORT_IN_F) == (97, 49, 61, 87)

    def test_seam_frame_is_the_port_pose():          # every aspect: f97 == portPose (pos < 1 mm, aim < 0.1 deg, vfov == pose fov)
    def test_overlap_follows_the_live_ride():        # f98..103 within 2 cm of opening.ride sampled at (f - 97) / 24
    def test_arrives_at_port_moving():               # speed over f90-96 within 25 % of opening.startSpeed, direction within 5 deg of the beam
    def test_never_stops_after_the_reveal():         # speed > 0.15 m/s on every frame 40..103
    def test_no_wall_stare():                        # f40..96: ray along the view axis hits geometry at >= 1.5 m, or hits nothing (through the port)
    def test_lamp_strikes_at_61():                   # OP_Beam energy 0 at f60, > 1000 at f61
    def test_work_light_off_at_49():                 # OP_WorkLight energy > 0 at f48, == 0 at f49
    def test_cameras_move_like_rigs():               # crane f1-48 clearance 0.08; cablecam f48-103 clearance 0.05 (ignore OP_Haze)
    def test_hall_is_the_real_venue():               # a COL_Vignette collection exists with > 200 seat instances
    ```
    `test_reel_fills_frame_upright`, `test_whole_reel_stays_in_frame` (now frames 1-48), `test_portrait_is_recomposed`, `test_projector_revealed_before_strike` stay. `test_outputs`: sizes as before; the last frame is NOT white (luma < 0.8); posters unchanged in budget.
- [ ] **Step 2: Run** `python art/run_tests.py opening`: FAIL on the new tests.
- [ ] **Step 3: Implement** in order: leaks (emissive strips along the lamphouse door seam and between the fins, keyed with the strike flicker), hall swap, then the camera (one Bezier chain through the waypoints above, arc-length timed with a profile that keeps f1-48 identical to v2's path shape but ends f48 at the speed the next segment starts with; DOF follows the reel, then the lens, then infinity through the port), then encode without the white fade (`encode` drops the fade filter).
- [ ] **Step 4: Preview** frames 1, 24, 48, 55, 61, 66, 75, 86, 92, 97, 103 for both aspects at 25 % (the scratch preview approach from v2), look at them: light leaks read, beam shaft visible in haze, the port sweep, no wall stare, hall readable at f97. Fix before the full render.
- [ ] **Step 5: Full build** `pnpm art:opening`, `python art/run_tests.py opening`: all PASS, sizes in budget.
- [ ] **Step 6: Commit** `feat(art): opening v3 - one unbroken shot from the reel through the port`.

### Task 4: Page: letterbox, live hand-over by crossfade

**Files:** Modify `src/opening/Opening.tsx`; Test `tests/e2e/opening-seam.spec.ts`, `tests/e2e/opening.spec.ts`, `tests/e2e/opening-shots.spec.ts` (shot times: gate, 1.0, 2.2, 3.0, 3.8, 4.1, 6, 9, done).

**Interfaces:** Consumes `BEATS`, `OVERLAP`, `VIDEO_SECONDS`, `barsAt` (Task 1).

Behaviour: two bar elements (`data-testid="bars-top"/"bars-bottom"`) sized from the viewport to the 2.39:1 (landscape) or 1:1 (portrait) window, scaled by `barsAt(story)` every frame (transform, no layout). At story >= seam with the live scene ready: start the ride at `now`, keep the video visible and fade its opacity 1 → 0 over OVERLAP on the story clock, then hide it; no bloom. Live not ready: old path (bloom 1, hold, hum loop, ride, bloom fades), bars open anyway. No WebGL / scene failed: unchanged. Wake the 3D view 0.8 s before the seam (was 0.6).

- [ ] **Step 1: Failing tests**
  - seam spec, new `test("hand-over is a crossfade, never white")` (ready scene): log per frame; no frame has bloom > 0; video opacity goes 1 → 0 within 0.25-0.4 s after phase becomes "ride"; first ride camera position within 5 cm of portPose.
  - seam spec `test("seam luma matches")`: screenshot luma at story 3.95 (video) and at 4.15 (crossfade) differ by < 30 %.
  - keep the existing hold test, rewritten to force the hold (`delayReadyMs`), and assert the bloom path there.
  - opening spec `test("bars never hide the controls")` at all three viewports: Start (gate) and Skip/Mute (film) are visible, enabled and their bounding boxes are not covered by the bars (`elementFromPoint` at their centres returns the button).
  - opening spec `test("bars open into the hall")`: bars' visible height > 0 at story 3.0, == 0 at story 4.5.
- [ ] **Step 2: Run** `pnpm exec playwright test opening`: new tests FAIL.
- [ ] **Step 3: Implement** in `Opening.tsx` (bars layer above the video and bloom, below the controls: z-order video < bloom < bars < controls).
- [ ] **Step 4: Run** `pnpm test`, `pnpm exec playwright test opening`: PASS. Then review shots `SHOT_DIR=art/out/opening/review/site-v3 pnpm exec playwright test opening-shots` at desktop, 360, 390; look at them.
- [ ] **Step 5: Commit** `feat(opening): letterbox and a crossfade hand-over into the live hall`.

### Task 5: Review and hand to the owner

- [ ] **Step 1:** Final whole-change review: fresh Opus reviewer + `codex exec` (read-only). Fix Critical/Important with RED→GREEN tests; minors to the ledger.
- [ ] **Step 2:** Update `TODO.md` (v3 done; next: owner watches, then the sound redesign) and the FocalPass memory note; commit `docs: opening v3 done`.
- [ ] **Step 3:** Restart `pnpm dev` on 3100 for the owner.

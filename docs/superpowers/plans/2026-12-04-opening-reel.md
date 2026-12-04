# Opening v2 (real reel, pull-back reveal) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the opening's first 2 s with a real-looking 35 mm reel, already mounted, that spins up on the press while one camera move pulls back and swings round to the lens; everything from the lamp strike on stays as it is.

**Architecture:** Only the Blender close-ups (`art/opening/`) and two small web constants change. The reel is rebuilt in `projector.py`; shot 1 in `build_opening.py` becomes a pull-back that ends on the beam shot's first pose so the two read as one move. The slide-on beat (`reelSeated`) and the clack layer go away; the press sound becomes the projector recording's own switch click.

**Tech Stack:** Blender 5.3 bpy/bmesh (headless via `art/build.py`), EEVEE, ffmpeg, Python test harness `art/run_tests.py`, Next.js/TypeScript, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-opening-reel-design.md` (changes the 0-3 s of `docs/superpowers/specs/2026-12-03-opening-design.md`; read both).

## Global Constraints

- 10 s max from the press; seam stays at 3.0 s (frame 72 at 24 fps), lamp strike at frame 56, `CUT` stays 49 unless Task 3 joins the shots (then 49 is only where the work light goes off).
- The last frame stays fully white (luma >= 0.9) and the beam camera still ends exactly on `opening.portPose` (position < 1 mm, aim < 0.1 deg, vfov = pose fov).
- Desktop 16:9 (1920x1080) and phone portrait (1080x2160) composed separately, never a crop.
- Generic design, no brand names or brand look (existing `test_no_brand_names` stays).
- Video files <= 1.5 MB each, posters <= 150 KB.
- Free/CC0 sources only; every source in `art/opening/SOUNDS.md`. No new download is needed in this plan.
- Commits: no Claude co-author trailer. Do not push.

## Review Focus

1. **Reel cut off or tilted on the poster (frame 1) at phone size:** the whole reel, both flanges' outer rim, is inside the portrait frame with margin. Test: `test_reel_fills_frame_upright` (Task 3) for both aspects.
2. **Reel spinning so fast it blurs or strobes at 24 fps (wagon-wheel):** steady spin 0.8 rev/s with 6 windows = 4.8 window passes/s, far below the 12/s strobe point. Test: `test_reel_spin_speed` (Task 2).
3. **A visible jump where shot 1 meets the beam shot:** if joined, position step f48->f49 <= 2x the step f47->f48 and aim change <= 2 deg. Test: `test_pull_back_joins_beam` (Task 3).
4. **Camera clipping into the projector or reel during the arc:** `camera_check` clearance 0.08 m on shot 1. Test: `test_cameras_move_like_rigs` (Task 3).
5. **Press sound gone or doubled after removing the clack:** the reel layer starts with an audible click within its first 0.15 s and no layer named clack is scheduled. Test: `test_reel_starts_with_click` (Task 1), `openingAudio.test.ts` schedule.

---

### Task 1: No slide-on, no clack (timeline + sound)

**Files:**
- Modify: `src/opening/timeline.ts` (BEATS), `src/opening/audio.ts` (LAYERS, SCHEDULE, start()), `art/opening/build_audio.py` (LAYERS, SCHEDULE, GAIN_DB, build_layers), `art/opening/SOUNDS.md` (clack rows -> note "not used since 2026-12-04", keep credits), `art/opening/build_opening.py` (`beats_ok`: drop the reelSeated assert)
- Delete outputs: `public/opening/audio/clack.{m4a,ogg}`
- Regenerate: `art/out/layout/grand-cinema.json` via `pnpm export:layout`
- Test: `tests/unit/timeline.test.ts`, `tests/unit/openingAudio.test.ts`, `art/tests/test_opening_audio.py`

**Interfaces:**
- Produces: `BEATS = { reelRun: 2.0, strike: 2.3, seam: 3.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 }`; `LAYERS = ["reel","strike","hum","note","room"]`; `SCHEDULE = { reel: 0, strike: 2.3, hum: 2.3, note: 3.0, room: 3.0 }` (TS and Python identical).

- [ ] **Step 1: Update the failing tests**
  - `timeline.test.ts`: `expect(BEATS).toEqual({ reelRun: 2.0, strike: 2.3, seam: 3.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 })`.
  - `openingAudio.test.ts`: SCHEDULE equals `{ reel: 0, strike: 2.3, hum: 2.3, note: 3.0, room: 3.0 }`; replace the clack start assertion with `expect(starts(calls, "reel")).toEqual([10])`; `expect(LAYERS).not.toContain("clack")`.
  - `test_opening_audio.py`: drop clack from durations and from the credit loop (keep the other five; `credits.count("CC0") >= 5`); `reel` duration 1.9-2.15 s stays; add:
    ```python
    def test_reel_starts_with_click():
        s = A.read(A.wav("reel"))
        head = max(abs(x) for x in s[: int(0.15 * A.SR)])
        body = sorted(abs(x) for x in s[int(0.5 * A.SR): int(1.5 * A.SR)])[-int(0.01 * A.SR)]
        assert head >= body * 1.5, (head, body)    # a transient louder than the running motor
    ```
- [ ] **Step 2: Run them, expect FAIL:** `pnpm test -- timeline openingAudio` and `python art/run_tests.py opening_audio`.
- [ ] **Step 3: Implement.** Remove `reelSeated` and every clack reference listed above. In `build_audio.py` cut the reel from the onset of the BigSoundBank recording's own switch click (find it with `ffmpeg -af silencedetect` or the first sample above -30 dBFS in 0.0-0.30 s; start 10 ms before it), 2.0 s long, keep the 1.6 s fade-out. Raise `GAIN_DB["reel"]` only if the mix test needs it.
- [ ] **Step 4: Rebuild + run:** `pnpm art:audio`, `pnpm export:layout`, then `pnpm test` and `python art/run_tests.py opening_audio`. Expected: all PASS, LUFS within 1 dB of -22.
- [ ] **Step 5: Commit** `feat(opening): reel already mounted - drop the slide-on beat and the clack`.

### Task 2: A real 35 mm reel

**Files:**
- Modify: `art/opening/projector.py` (`_reel`, `_flange`, materials, `_film_path` first point, `_animate_reels`; remove `SLIDE`, `SEATED_FRAME`)
- Test: `art/tests/test_opening_projector.py`

**Interfaces:**
- Consumes: nothing new.
- Produces: `P["feed_reel"]` (hub object, origin at hub centre, axis X, unchanged name `SM_Reel_Feed`), `P["feed_flanges"]: list[Object]` (the two flange objects), constants `SPIN_FROM = 2`, `SPIN_REV_S = 0.8`, `WINDOWS = 6`. Action name becomes `FP_ReelSpin`.

Look (from the spec): brushed aluminium flanges with 6 large cut-out windows between a hub ring (r ~0.05) and a rolled outer rim; hub with a square drive hole and key slot; a little handling wear (roughness breakup + a few shallow dents via displacement noise, small); film pack r 0.16 with visible layered wraps (concentric ring bump: Wave texture, rings, on the pack's side faces) and a faint sheen; the film leaves the pack on a tangent to the first roller. Reel dimensions stay (REEL_R 0.19, REEL_W 0.045).

- [ ] **Step 1: Replace `test_reel_seats_on_spindle` / `test_reel_spins_after_seating` with failing tests**
  ```python
  def test_reel_mounted_from_frame_1():
      reel = P["feed_reel"]
      for f in (1, 24, 72):
          bpy.context.scene.frame_set(f)
          assert (reel.matrix_world.translation - P["spindle"].matrix_world.translation).length < 0.002, f

  def test_reel_spin_speed():
      import projector
      sc, reel = bpy.context.scene, P["feed_reel"]
      sc.frame_set(1); a1 = reel.rotation_euler.x
      sc.frame_set(projector.SPIN_FROM); a2 = reel.rotation_euler.x
      assert abs(a2 - a1) < 1e-6                      # still on the poster frame
      sc.frame_set(24); a = reel.rotation_euler.x
      sc.frame_set(48); b = reel.rotation_euler.x
      rev_s = abs(b - a) / (2 * math.pi)             # 24 frames = 1 s
      assert 0.6 <= rev_s <= 1.0, rev_s
      assert rev_s * projector.WINDOWS < 12, rev_s    # no wagon-wheel strobe at 24 fps

  def test_flange_has_windows():
      import projector
      deps = bpy.context.evaluated_depsgraph_get()
      for fl in P["feed_flanges"]:
          m = fl.matrix_world
          hits = []
          for i in range(72):
              a = i * 2 * math.pi / 72
              p = m @ Vector((0.0, 0.11 * math.cos(a), 0.11 * math.sin(a)))   # flange plane is local YZ
              o = p + m.to_3x3() @ Vector((0.05, 0, 0))
              hit, *_rest, obj, _m = bpy.context.scene.ray_cast(deps, o, (p - o).normalized(), distance=0.1)
              hits.append(bool(hit and obj == fl))
          runs = sum(1 for i in range(72) if not hits[i] and hits[i - 1])
          assert runs == projector.WINDOWS, runs

  def test_reel_materials_read_real():
      alu = bpy.data.materials["M_ReelAlu"]
      b = next(n for n in alu.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
      assert b.inputs["Anisotropic"].default_value >= 0.3        # brushed
      film = bpy.data.materials["M_FilmStock"]
      assert any(n.type == "TEX_WAVE" for n in film.node_tree.nodes)   # wound layers
  ```
  Flip the flange-plane axes in the test if `_flange` keeps a different local frame; the assertion stays "6 gaps at r = 0.11".
- [ ] **Step 2: Run, expect FAIL:** `python art/run_tests.py opening_projector`.
- [ ] **Step 3: Implement** the reel per the look above. `_animate_reels`: no location keys; rotation 0 until `SPIN_FROM` (frame 2 = the press), ease up to `SPIN_REV_S` by frame 20, constant after (linear extrapolation to frame 72); take-up the same direction at `SPIN_REV_S * PACK_R / 0.07`. Return `feed_flanges` in `P`.
- [ ] **Step 4: Run** `python art/run_tests.py opening_projector`: all PASS (old `test_lens_on_the_beam`, `test_no_brand_names` etc. included).
- [ ] **Step 5: Look.** Render one still of the reel close (EEVEE, 960 px) to `art/out/opening/review/reel.png`, view it; it must read as a real reel at a glance (windows, wound film, brushed metal, no chrome-toy look). Fix before committing.
- [ ] **Step 6: Commit** `feat(art): opening reel rebuilt as a real 35 mm projection reel`.

### Task 3: Pull-back reveal, render, encode

**Files:**
- Modify: `art/opening/build_opening.py` (`_reel_shot` -> `_pull_back_shot`, `_lights` for the reveal, `bind`, module doc), `art/tests/test_opening_shots.py`
- Regenerate: `public/opening/opening-{16x9,portrait}.{mp4,webm}`, `poster-{16x9,portrait}.webp` via `pnpm art:opening` (~10 min)

**Interfaces:**
- Consumes: `P["feed_reel"]`, `P["feed_flanges"]`, `projector.REEL_R` (Task 2); `_beam_shot` unchanged.
- Produces: `R["cams"][aspect] = (pull_back_cam, beam_cam)` (same tuple shape), constant `JOINED: bool`.

Move: frame 1 looks along the reel axis from the operator side (+X), reel centred, whole reel in frame. From frame 2 the camera eases out (crane feel), pulling back and arcing round toward the lens side and up, so by about frame 40 the whole projector reads (reel, film path, body, lens, lamphouse), then settles into the beam shot's first pose at frame 49 (`_beam_shot` frame-CUT position/aim). One prime lens per aspect, no zoom. If the join cannot pass `crane` limits and clearance, set `JOINED = False`, end shot 1 on a rest pose beside the lens and keep the v1 cut; note it in the ledger.

- [ ] **Step 1: Failing tests** (replace the reel parts of `test_cameras_move_like_rigs` and `test_portrait_is_recomposed`'s frame-1 check stays):
  ```python
  def _ndc(cam, p):
      from bpy_extras.object_utils import world_to_camera_view
      return world_to_camera_view(SC, cam, p)

  def test_reel_fills_frame_upright():
      import projector
      for a, (cam, _b) in R["cams"].items():
          B.bind(R["cams"], a); SC.frame_set(1)
          hub = R["parts"]["feed_reel"].matrix_world
          ax = (hub.to_3x3() @ Vector((1, 0, 0))).normalized()
          up = ax.orthogonal().normalized(); side = ax.cross(up)
          pts = [_ndc(cam, hub.translation + (up * math.cos(t) + side * math.sin(t)) * projector.REEL_R)
                 for t in [i * math.pi / 18 for i in range(36)]]
          xs, ys = [p.x for p in pts], [p.y for p in pts]
          assert min(xs) > 0.04 and max(xs) < 0.96 and min(ys) > 0.04 and max(ys) < 0.96, (a, xs, ys)   # whole reel
          span = max(ys) - min(ys) if a == "16x9" else max(xs) - min(xs)
          assert 0.55 <= span <= 0.85, (a, span)                                                        # fills it
          look = (cam.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
          assert math.degrees(look.angle(-ax)) < 20, a                                                   # seen face-on
          cam_up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
          assert abs(math.degrees(math.atan2(cam_up.cross(Vector((0, 0, 1))).dot(look), cam_up.z))) < 2, a  # no roll

  def test_projector_revealed_before_strike():
      for a, (cam, _b) in R["cams"].items():
          B.bind(R["cams"], a); SC.frame_set(44)
          for k in ("lens", "lamphouse", "feed_reel"):
              p = _ndc(cam, R["parts"][k].matrix_world.translation)
              assert 0 < p.x < 1 and 0 < p.y < 1 and p.z > 0, (a, k, p)

  def test_pull_back_joins_beam():
      if not B.JOINED:
          return
      for a, (pb, beam) in R["cams"].items():
          SC.frame_set(B.CUT - 2); p0 = pb.matrix_world.translation.copy()
          SC.frame_set(B.CUT - 1); p1 = pb.matrix_world.translation.copy(); l1 = pb.matrix_world.to_3x3() @ Vector((0, 0, -1))
          SC.frame_set(B.CUT); p2 = beam.matrix_world.translation.copy(); l2 = beam.matrix_world.to_3x3() @ Vector((0, 0, -1))
          assert (p2 - p1).length <= 2 * max((p1 - p0).length, 0.3 / 24), a
          assert math.degrees(l1.angle(l2)) <= 2.0, a
  ```
  In `test_cameras_move_like_rigs`, shot 1 uses `camera_check.run(pb.name, "crane", 1, B.CUT - 1, clearance=0.08, ignore=("OP_Haze",))`.
- [ ] **Step 2: Run, expect FAIL:** `python art/run_tests.py opening_shots` (skip `test_outputs` failures until Step 5).
- [ ] **Step 3: Implement** `_pull_back_shot(P, lay, aspect) -> Object` (keyframes every frame 1..48, eased; DOF focus on the reel at frame 1 racking to the lens by frame 44, f/4 so the reel is sharp edge to edge) and a reveal light: the work light also catches the body and lens as the camera arrives (keep it switching off at CUT). `bind` uses one marker when `JOINED` is False or True alike (pull-back from 1, beam from CUT).
- [ ] **Step 4: Preview** `render(a, cams, frames=[1, 12, 24, 36, 44, 48, 49, 56], scale=50, samples=16)` for both aspects, tile into `art/out/opening/review/sheet-{aspect}.png` with ffmpeg, look at them. Fix framing/light before the full render.
- [ ] **Step 5: Full build** `pnpm art:opening`, then `python art/run_tests.py opening`: all PASS incl. `test_outputs` (sizes, white last frame).
- [ ] **Step 6: Commit** `feat(art): opening pull-back reveal from the reel to the lens`.

### Task 4: Check it in the site and hand it to the owner

**Files:** `TODO.md`, ledger `.superpowers/sdd/2026-12-04-opening-reel/progress.md` (git-ignored)

- [ ] **Step 1:** `pnpm exec playwright test opening` (opening, seam, scene hooks) and `pnpm test`: all PASS.
- [ ] **Step 2:** Review shots `SHOT_DIR=art/out/opening/review/site pnpm exec playwright test opening-shots` at desktop, 360x640 and 390x664; check the poster shows the whole reel on all three and Start/Skip don't cover it.
- [ ] **Step 3:** Whole-change review by one fresh Opus reviewer (plus `codex exec` if it has quota): visual realism of the reel, the move, the seam. Apply only legit findings; log rulings in the ledger.
- [ ] **Step 4:** Update `TODO.md` (v2 done, sound redesign is next), commit `docs: opening v2 done`.
- [ ] **Step 5:** Start `pnpm dev` (port 3100) for the owner to watch; tell them to clear localStorage `focalpass.opening.seen` to replay.

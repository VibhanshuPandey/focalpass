# Seat and Hall Kit (Blender) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Script-built, phone-ready GLB models for the premium cinema: a standard seat (Silver/Gold), a recliner that opens and closes, and the hall modules, plus a manifest of the numbers the engine needs.

**Architecture:** Every asset is built from an empty scene by Python scripts in `art/kit/` run inside Blender 5.3 (headless for tests and builds, live through MCP for looking). Hero meshes carry the detail; mid LODs get it baked into normal/ORM maps; a far LOD keeps silhouettes. `export_kit.py` writes GLBs and `manifest.json` into `public/models/kit/`. This is plan 1 of 3 (lighting states, recline toggle, moviegoers, screen masking, accessibility, inspector and scores are plans 2-3); plan 2 (engine foundations) and plan 3 (integration + seat inspector) consume the manifest and GLBs.

**Tech Stack:** Blender 5.3 Python (bpy, bmesh), vendored MIT scripts from EL4CTEO/blender-skills (commit 1a1cc6c), glTF 2.0 (GLB, meshopt, WebP), host Python 3 test runner.

**Spec:** `docs/superpowers/specs/2026-11-27-seat-hall-kit-design.md`

## Global Constraints

- Blender 5.3 at `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (override with env `BLENDER_EXE`).
- Every asset rebuilds from an empty scene by committed scripts. No hand edits, no downloaded models, no paid generators.
- Units metres; Blender Z up; **seat front faces Blender -Y** (exports to glTF +Z, the engine's "faces the screen"). Seat origin = floor point under the seat centre.
- Names: meshes `SM_`, materials `M_`, textures `T_`, empties `EMPTY_`, collections `COL_`.
- Budgets: standard hero ≤ 2500 tris; recliner hero ≤ 4000 tris (all parts); mid LOD ≤ 700 tris; far LOD ≤ 150 tris; hall module ≤ 1000 tris each; one 1024 px texture set (base colour, normal, ORM) per seat type; each GLB ≤ 300 KB; whole kit ≤ 2 MB.
- Recliner numbers (from the spec): eye above floor upright 1.12 m, reclined ≈ 0.95 m; eye ≈ 0.30 m back when reclined; head pitch 15-20° up reclined; back angle ≈ 100° upright, ≈ 150° reclined; footrest reach ≈ 0.5 m. Standard seat eye 1.15 m.
- Look: premium, real, not a game asset pack. Original design; standards-based numbers; no brand trade dress.
- Commits: author `Vibhanshu Pandey <pandeyvibhanshu007@gmail.com>`, no AI co-author trailer. Do not push.

## Review Focus

- Running a build script twice must not duplicate objects, materials or images (idempotent rebuild).
- The recliner's back and footrest must not intersect the base anywhere between upright and reclined.
- Exported GLBs must face +Z with Y up; a seat exported facing the wrong way would sit backwards in every venue.
- Data textures (normal, ORM) must be Non-Color and base colour sRGB after baking; wrong colour spaces wash out the look on the web.
- A standard seat must fit its 0.55 m spacing including armrests, or adjacent seats overlap (z-fighting) in every row.

---

### Task 1: Kit scaffold, vendored tools and test runner

**Files:**
- Create: `art/vendor/blender-skills/` (copy `_bpyx.py`, `qa_check.py`, `mesh_stats.py`, `make_lods.py`, `bake_maps.py`, `build_pbr_material.py`, `smart_material.py`, `export_asset.py` from `~/.claude/skills/blender-*/scripts/`) + `LICENSE` (MIT, from the repo clone) + `README.md` (source URL and commit 1a1cc6c)
- Create: `art/kit/common.py`, `art/run_tests.py`, `art/tests/harness.py`, `art/tests/test_common.py`
- Modify: `package.json` (scripts `art:test`, `art:build`), `.gitignore` (add `art/spike/` and `art/out/`; `art/review/` stays tracked)

**Interfaces:**
- Produces (`art/kit/common.py`): `DIMS: dict` (all spec numbers above, one source); `reset_collection(name: str) -> bpy.types.Collection` (removes the collection's objects and orphaned meshes/materials it created, then returns an empty linked collection); `box(name, size, loc, coll) -> Object`; `tris(obj) -> int` (evaluated triangles); `vendor(module: str)` (imports a vendored script by name).
- Produces (`art/tests/harness.py`): `run(globals())` executes every `test_*` function, prints `PASS/FAIL name`, exits 1 on any failure.
- Produces (`art/run_tests.py`, host Python): `python art/run_tests.py [filter]` runs each `art/tests/test_*.py` with `blender -b --factory-startup --python-exit-code 1 -P <file>` and returns non-zero if any fails.

- [ ] **Step 1: Write the failing test** `art/tests/test_common.py`: `test_dims_match_spec` asserts `DIMS["standard"]["eye"] == 1.15`, `DIMS["recliner"]["eye_upright"] == 1.12`, `DIMS["recliner"]["back_deg"] == (100, 150)`, `DIMS["recliner"]["footrest_reach"] == 0.5`; `test_reset_collection_idempotent` creates a box in `COL_Test` twice via `reset_collection` and asserts exactly one object and one mesh named `SM_TestBox` exist.
- [ ] **Step 2: Run** `python art/run_tests.py common` — Expected: FAIL (module `common` not found).
- [ ] **Step 3: Implement** the files above; `common.py` adds `art/vendor/blender-skills` and `art/kit` to `sys.path`.
- [ ] **Step 4: Run** `python art/run_tests.py common` — Expected: `PASS test_dims_match_spec`, `PASS test_reset_collection_idempotent`, exit 0.
- [ ] **Step 5: Commit** `chore(art): kit scaffold, vendored blender-skills tools, test runner`

### Task 2: Standard seat (hero)

**Files:**
- Create: `art/kit/seat_standard.py`, `art/tests/test_seat_standard.py`

**Interfaces:**
- Consumes: `common.DIMS`, `reset_collection`, `tris`, `vendor("qa_check")`
- Produces: `build_standard() -> dict` returning `{"objects": [names], "tris": int}`; objects in `COL_SeatStandard`: `SM_SeatStd_Shell` (seat + back as one sculpted shell), `SM_SeatStd_Cushion`, `SM_SeatStd_ArmL` (left armrest with cupholder recess, shared between neighbours; the right end-of-row armrest is `SM_SeatStd_ArmEnd`, built but placed only at row ends), `SM_SeatStd_Plate` (row/number plate on the back's top edge), `SM_SeatStd_Leg`; material slots `M_FabricSeat`, `M_ArmPad`, `M_MetalDark`, `M_Glow` (piping strip along the back edge, emission mask for the status glow).

Shape (builder's freedom within): seat height 0.45, back top 1.05 above floor, back 10° past vertical, seat depth 0.55, cushion 0.48 wide, sculpted wing-shaped back with a channel seam; midpoly bevel stack (`apply_stack` preset `midpoly`).

- [ ] **Step 1: Write the failing tests:** `test_tri_budget` (sum ≤ 2500); `test_fits_spacing` (world bbox width of shell + ArmL ≤ 0.55); `test_heights` (back top 1.05 ± 0.03, seat top 0.45 ± 0.03); `test_faces_minus_y` (cushion front edge y < back y); `test_qa_clean` (`qa_check.run(objects=..., profile="game")["pass"]` is True, no errors); `test_rebuild_idempotent` (two builds → same object count, no `.001` names).
- [ ] **Step 2: Run** `python art/run_tests.py seat_standard` — Expected: FAIL (no `seat_standard`).
- [ ] **Step 3: Implement** `build_standard()` with bmesh + modifiers, applied at the end of the build.
- [ ] **Step 4: Run** — Expected: all six PASS.
- [ ] **Step 5: Commit** `feat(art): standard cinema seat hero mesh`

### Task 3: Recliner (hero) with hinges and poses

**Files:**
- Create: `art/kit/seat_recliner.py`, `art/tests/test_seat_recliner.py`

**Interfaces:**
- Consumes: `common.*`
- Produces: `build_recliner() -> dict`; objects in `COL_Recliner`: `SM_Recliner_Base` (seat, arms with walnut tops and cupholders, plinth hiding the mechanism), `SM_Recliner_Back` (origin on the back hinge), `SM_Recliner_Footrest` (origin on the footrest hinge), `SM_Recliner_Glow` (stitch-line glow strip, parented to the back), `EMPTY_Eye` (parented to the back so it follows the recline); `pose_recliner(t: float) -> None` (t 0 = upright, 1 = reclined; back rotates 100° → 150° from horizontal seat, footrest rotates out to reach 0.5 m; linear in angle); `eye_point(t: float) -> tuple[float, float, float]` (world position of `EMPTY_Eye`), `hinges() -> dict` (`{"back": [x,y,z], "footrest": [x,y,z]}`).

Shape: width 0.80, seat height 0.48, back top 1.10 upright, padded wings at the head, stitched leather channels.

- [ ] **Step 1: Write the failing tests:** `test_parts_and_origins` (four meshes + `EMPTY_Eye` exist; Back/Footrest origins equal `hinges()`); `test_tri_budget` (all parts ≤ 4000); `test_upright_eye` (`eye_point(0)` z = 1.12 ± 0.03); `test_reclined_eye` (`eye_point(1)` z = 0.95 ± 0.04 and y moved +0.30 ± 0.05 toward the back, i.e. +Y); `test_back_angles` (back angle 100° ± 2 at t 0 and 150° ± 2 at t 1); `test_footrest_reach` (at t 1 the footrest's min y is 0.50 ± 0.03 in front of the base's front face); `test_no_intersection` (BVH overlap between Base and Back, Base and Footrest is empty at t = 0, 0.25, 0.5, 0.75, 1); `test_qa_clean` (at t 0).
- [ ] **Step 2: Run** `python art/run_tests.py seat_recliner` — Expected: FAIL.
- [ ] **Step 3: Implement** `build_recliner`, `pose_recliner`, `eye_point`, `hinges`.
- [ ] **Step 4: Run** — Expected: all eight PASS.
- [ ] **Step 5: Commit** `feat(art): recliner with hinged back and footrest`

### Task 4: Materials and wear

**Files:**
- Create: `art/kit/materials.py`, `art/tests/test_materials.py`
- Modify: `seat_standard.py`, `seat_recliner.py` (call `apply_materials` at the end of build)

**Interfaces:**
- Consumes: `vendor("build_pbr_material")`, `vendor("smart_material")`
- Produces: `apply_materials(kind: str, variant: str = "silver") -> list[str]` for kind `"standard" | "recliner" | "hall"`; materials `M_FabricSilver` (deep charcoal-blue woven fabric), `M_FabricGold` (warm aubergine velvet with bronze piping), `M_Leather` (oxblood stitched leather), `M_Walnut`, `M_MetalDark` (satin dark bronze), `M_ArmPad`, `M_Glow` (Emission Strength 0 in the authored file; emission colour white; the engine drives it), `M_AcousticFabric`, `M_Carpet`, `M_CoveLight`, `M_ExitGreen`. Light wear via `smart_material` (`--wear 0.15 --grime 0.2 --breakup 0.3`) on fabric and leather only.

- [ ] **Step 1: Write the failing tests:** `test_all_materials_exist` (names above); `test_slots_assigned` (no face on an empty slot; via `qa_check`); `test_glow_is_emissive_mask` (`M_Glow` has an Emission Color input linked or set, Emission Strength 0); `test_variant_switch` (`apply_materials("standard","gold")` puts `M_FabricGold` on `SM_SeatStd_Shell`).
- [ ] **Step 2: Run** `python art/run_tests.py materials` — Expected: FAIL.
- [ ] **Step 3: Implement** `materials.py`; values from `build_pbr_material` presets (`fabric`, `wood`, `plastic`) with colour overrides.
- [ ] **Step 4: Run** — Expected: four PASS; re-run `seat_standard` and `seat_recliner` — still PASS.
- [ ] **Step 5: Commit** `feat(art): premium materials, light wear and glow mask`

### Task 5: Premium hall modules

**Files:**
- Create: `art/kit/hall_modules.py`, `art/tests/test_hall_modules.py`

**Interfaces:**
- Produces: `build_hall() -> dict`; objects in `COL_Hall`, each origin at its mounting point: `SM_WallPanel` (1.2 × 3.0 m fabric panel with 15 mm reveal, mounts on a wall plane), `SM_CoveStrip` (2.0 m light strip with diffuser, `M_CoveLight`), `SM_StepLight` (riser light, 0.12 × 0.04 m face), `SM_MaskCurtain` (pleated 1.0 × 7.0 m panel, used left/right for Flat masking and top/bottom for Scope trims), `SM_Speaker` (surround speaker 0.35 × 0.25 × 0.5 m), `SM_ExitSign` (0.35 × 0.15 m, "EXIT" text mesh, `M_ExitGreen`), `SM_HandRail`. Carpet is a material only.

- [ ] **Step 1: Write the failing tests:** `test_modules_exist`; `test_tri_caps` (each ≤ 1000); `test_mount_origins` (WallPanel origin at back face centre-bottom; StepLight origin on its back face); `test_emissive` (CoveStrip, StepLight, ExitSign use emissive materials); `test_qa_clean` (each module).
- [ ] **Step 2: Run** `python art/run_tests.py hall` — Expected: FAIL.
- [ ] **Step 3: Implement** `build_hall()`.
- [ ] **Step 4: Run** — Expected: five PASS.
- [ ] **Step 5: Commit** `feat(art): premium hall modules`

### Task 6: LODs and baked texture sets

**Files:**
- Create: `art/kit/lods_bake.py`, `art/tests/test_lods_bake.py`

**Interfaces:**
- Consumes: `vendor("make_lods")`, `vendor("bake_maps")`, the hero objects from Tasks 2-3
- Produces: `make_seat_lods(kind: str) -> dict` creating `<hero>_LOD1` (mid) and `<hero>_LOD2` (far) for every seat part (recliner parts keep their hinge origins at every LOD); `bake_seat(kind: str, res: int = 1024) -> dict` baking hero → LOD1 normal + AO + roughness + metallic + base colour into `art/out/textures/T_<Kind>_{BaseColor,Normal,ORM}.png` (ORM via `--pack-orm`); for the standard seat also `T_Standard_BaseColor_Gold.png`; `T_<Kind>_Glow.png` (glow mask) rendered from `M_Glow` faces.

- [ ] **Step 1: Write the failing tests:** `test_lod_budgets` (LOD1 sum ≤ 700, LOD2 sum ≤ 150 per seat type); `test_hinges_kept` (recliner Back/Footrest LOD origins equal `hinges()`); `test_textures_written` (files exist, 1024 × 1024); `test_colour_spaces` (Normal and ORM images Non-Color, BaseColor sRGB, on the LOD1 materials); `test_lod1_material_uses_bake` (LOD1 material's Base Color, Normal and ORM come from the baked images).
- [ ] **Step 2: Run** `python art/run_tests.py lods` — Expected: FAIL.
- [ ] **Step 3: Implement** (decimate ratios tuned per part; bake with Cycles, GPU if present, 64 samples, 16 px margin).
- [ ] **Step 4: Run** — Expected: five PASS.
- [ ] **Step 5: Commit** `feat(art): seat LODs and baked texture sets`

### Task 7: Export GLBs and the kit manifest

**Files:**
- Create: `art/kit/export_kit.py`, `art/tests/test_export_kit.py`
- Create (generated, committed): `public/models/kit/seat_standard.glb`, `seat_recliner.glb`, `hall_kit.glb`, `manifest.json`

**Interfaces:**
- Consumes: `vendor("export_asset")` preset `web` (meshopt + WebP)
- Produces: `export_kit(out_dir: str = "public/models/kit") -> dict`. GLB node names equal the Blender object names (so the engine finds `SM_Recliner_Back_LOD1` etc.). `manifest.json` (engine contract, read by plan 2):
```json
{
  "version": 1,
  "standard": { "eye": [0, 1.15, 0], "width": 0.55, "lods": ["", "_LOD1", "_LOD2"], "tris": [0, 0, 0],
                "variants": { "silver": "T_Standard_BaseColor.webp", "gold": "T_Standard_BaseColor_Gold.webp" } },
  "recliner": { "width": 0.80, "hinges": { "back": [0, 0, 0], "footrest": [0, 0, 0] },
                "backDeg": [100, 150], "footrestReach": 0.5,
                "eye": { "upright": [0, 1.12, 0], "reclined": [0, 0.95, -0.30] }, "headPitchDeg": [0, 17],
                "lods": ["", "_LOD1", "_LOD2"], "tris": [0, 0, 0] },
  "hall": { "modules": ["SM_WallPanel", "SM_CoveStrip", "SM_StepLight", "SM_MaskCurtain", "SM_Speaker", "SM_ExitSign", "SM_HandRail"] }
}
```
Coordinates in the manifest are glTF/engine space (Y up, +Z toward the screen); the zeros above are filled from the built scene.

- [ ] **Step 1: Write the failing tests:** `test_files_and_sizes` (three GLBs exist, each ≤ 300 KB, total ≤ 2 MB incl. manifest); `test_glb_nodes` (parsed GLB summary lists every part at every LOD by name); `test_faces_plus_z` (in the GLB, the recliner footrest LOD0 node's max z > base max z, i.e. front is +Z); `test_manifest_values` (eye and hinge values equal `eye_point`/`hinges()` converted Blender (x,y,z) → glTF (x,z,-y), ± 0.005; tris equal the built counts).
- [ ] **Step 2: Run** `python art/run_tests.py export` — Expected: FAIL.
- [ ] **Step 3: Implement** `export_kit()`.
- [ ] **Step 4: Run** — Expected: four PASS.
- [ ] **Step 5: Commit** `feat(art): export kit GLBs and manifest`

### Task 8: One-command build, review sheets, owner look

**Files:**
- Create: `art/kit/build_all.py`, `art/tests/test_build_all.py`, `art/review/` (contact sheets, committed)
- Modify: `TODO.md` (kit status)

**Interfaces:**
- Produces: `pnpm art:build` → `blender -b --factory-startup --python-exit-code 1 -P art/kit/build_all.py`: empty scene → Tasks 2-7 in order → `art/review/seat_standard.png`, `seat_recliner_upright.png`, `seat_recliner_reclined.png`, `hall_kit.png` (four-view material contact sheets via `review_shots`, 768 px) → prints one JSON summary (tris per asset, file sizes, QA pass).

- [ ] **Step 1: Write the failing test:** `test_build_all_from_empty` runs `build_all.main()` in a factory-startup scene and asserts the summary has `"qa_pass": true`, every budget met, and the four review PNGs exist.
- [ ] **Step 2: Run** `python art/run_tests.py build_all` — Expected: FAIL.
- [ ] **Step 3: Implement** `build_all.py`.
- [ ] **Step 4: Run** `pnpm art:test` (all suites) and `pnpm art:build` — Expected: every suite PASS; summary JSON printed; GLBs regenerated byte-stable enough that `git diff --stat public/models/kit` shows only expected changes.
- [ ] **Step 5: Owner look.** Load the built kit into the live Blender (MCP), place a short row of standard seats and two recliners (one upright, one reclined) under hall lighting, and show the owner the review sheets plus a `look` render from Row F. Record the owner's verdict in `TODO.md`. Changes requested → back to the owning task.
- [ ] **Step 6: Commit** `feat(art): one-command kit build and review sheets`

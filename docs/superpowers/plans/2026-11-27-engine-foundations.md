# Engine Foundations (Plan 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The cinema page renders the Blender kit instead of phase-1 boxes: premium seats (Silver/Gold, recliners that recline) with LODs and status glow, a hall generated from the venue JSON, and three lighting states, inside the phone budget (worst seat view <= 150k tris, <= 60 draw calls).

**Architecture:** Pure TypeScript engine modules in `src/venue/` (schema, layout, hall layout, LOD policy, recline poses, lighting values, kit manifest) with no React/three imports, unit-tested with Vitest. React Three Fiber components in `src/scene/` load `public/models/kit/*.glb` once, split them into parts, and draw one InstancedMesh per (tier, LOD, part, primitive); hall modules are instanced per module primitive. Visitor-facing controls (recline button, lighting switch, Scope/Flat, moviegoers) are plan 3; this plan exposes them through the view store and test hooks only.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, three 0.187, @react-three/fiber 9, @react-three/drei 10 (useGLTF with meshopt), zod 4, zustand 5, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-27-seat-hall-kit-design.md` (goals 1-4, 10; performance budget; builder's calls). Kit contract: `public/models/kit/manifest.json` (built by plan 1, `pnpm art:build`).

**Out of scope (plan 3):** visitor controls for recline / lighting / Scope-Flat, picture on the screen with masking (goal 6), moviegoers (goal 5), seat inspector + scores (goals 7-8), accessibility markings (goal 9), explicit fly-in path for the inspector.

**Owner decisions baked in (confirm at review):** stalls and recliner aisles widen to 1.2 m (`aisleWidth`, Codex safety review); Row F stays where it is (owner chose immersive front rows, 2026-11-27).

## Global Constraints

- Git user "Vibhanshu Pandey" <pandeyvibhanshu007@gmail.com>, no AI co-author lines, no push, branch `phase1-cinema`.
- TypeScript strict, no `any`. Read `node_modules/next/dist/docs/` before touching Next APIs (AGENTS.md).
- Engine axes: y up, z = distance from the screen (`src/venue/layout.ts`); kit GLBs are glTF Y-up, seat local +Z faces the screen; place them with the seat's `rotationY` exactly as phase 1 does.
- Eye offsets per seat type come from one constants module (`src/venue/seatTypes.ts`), read from the manifest; standard eye 1.15 m; recliner 1.12 m upright, 0.95 m and 0.30 m back reclined, head pitch 0 -> 17 deg.
- Recline animation about 1.2 s eased.
- Phone budget is hard: whole venue <= 150k triangles and <= 60 draw calls in any view (spec). LOD policy from `manifest.*.lodPolicy`: hero for the selected seat + 3 nearest neighbours, LOD1 within 13 m, LOD2 beyond.
- Status glow and lighting states are shader/uniform changes, not new meshes (spec). Status colours: available soft white `#f2efe6`, selected accent `#ffb347`, sold dark `#16181d`.
- Loader must set the meshopt decoder (GLBs require `EXT_meshopt_compression`); textures are WebP; glow masks are data (`NoColorSpace`); hero meshes need `vertexColors` (COLOR_0 = AO).
- Every UI-visible change: check desktop 1440x900 and phones 360x640, 390x664 before commit; name the UX law in the commit body.
- Dev tools load only in development. Test hooks only when `NEXT_PUBLIC_TEST_HOOKS=1` or development.

## Review Focus

1. **Kit fails to load** (404, slow 3G, decoder error): the scene shows the phase-1 box seats and room instead of nothing, and the 2D grid still works. Test in Task 4.
2. **Rapid seat changes while LODs reassign:** every seat is drawn exactly once (no gaps, no doubles) after any sequence of selects. Test in Task 3 (unit) and Task 5 (e2e count).
3. **Picking a seat on a merged LOD mesh:** a click on any LOD or part (body, row-end arm, recliner back/footrest) selects that seat, and a drag does not. Test in Task 5.
4. **Worst seat on a phone:** seat view from the worst seat (computed, not hard-coded) stays within 150k tris / 60 draw calls at 390x664. Test in Task 8.
5. **Previewing a sold seat:** sold seats can still be opened in seat view (it is a view preview, not a booking) and keep their dark glow; the 2D grid and the 3D status agree. Test in Task 5.

---

### Task 1: Venue schema v2 and seat types

**Files:**
- Modify: `src/venue/schema.ts`, `src/venue/layout.ts`, `src/venue/venues/grand-cinema.json`
- Create: `src/venue/seatTypes.ts`, `src/venue/kitManifest.ts`
- Test: `tests/unit/schema.test.ts`, `tests/unit/layout.test.ts`, `tests/unit/seatTypes.test.ts`

**Interfaces:**
- Produces (schema): tier gains `seatType: "standard" | "recliner"` (default `"standard"`) and `aisleWidth` (metres, default = `seatSpacingX`, i.e. phase-1 behaviour); category gains `variant: "silver" | "gold"` (default `"silver"`); venue gains `hall: { width: number; backZ: number; height: number }` (required). Validation: `aisleWidth >= seatSpacingX`, `hall.backZ` behind the last row, `hall.width >= screen.width`.
- Produces (layout): `Seat` gains `seatType`, `variant`, `blockStart: boolean`, `blockEnd: boolean`; aisles add `aisleWidth` of arc length instead of one seat spacing.
- Produces (`kitManifest.ts`): `parseKitManifest(data: unknown): KitManifest` (zod, mirrors `public/models/kit/manifest.json` v1) and `kit = parseKitManifest(manifestJson)`.
- Produces (`seatTypes.ts`): `eyeOffset(type: SeatType, recline: number): { up: number; back: number; pitchDeg: number }` (recline 0..1, linear) and `SEAT_WIDTH: Record<SeatType, number>` from the manifest.

- [ ] **Step 1: Write failing tests:** `schema.test.ts`: grand-cinema parses with `hall`; a tier with `aisleWidth: 0.3` (< seatSpacingX) fails with path `tiers.0.aisleWidth`; a venue whose `hall.backZ` is in front of the last row fails naming `hall.backZ`. `layout.test.ts`: with stalls `aisleWidth: 1.2` the arc gap between A5 and A6 is 1.2 + 0.55 +- 0.01 m; A1 and A6 are `blockStart`, A5 and A22 are `blockEnd`; K seats have `seatType "recliner"`, E seats `variant "gold"`. `seatTypes.test.ts`: `eyeOffset("standard", 0)` = `{up: 1.15, back: 0, pitchDeg: 0}`; `eyeOffset("recliner", 1)` = `{up: 0.95, back: 0.30, pitchDeg: 17}` (+-0.005); `parseKitManifest` rejects a manifest without `recliner.hinges`.
- [ ] **Step 2: Run** `pnpm test` - Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `grand-cinema.json`: stalls `aisleWidth: 1.2`, recliners `seatType: "recliner"`, `aisleWidth: 1.2`; categories `gold` -> `variant: "gold"`; `hall: { width: 17.6, backZ: 20.5, height: 11 }`. Import the manifest JSON statically (`resolveJsonModule`). Update phase-1 unit/e2e expectations that change because aisles widen (seat x positions), not the behaviour they test.
- [ ] **Step 4: Run** `pnpm test && pnpm typecheck` - Expected: all PASS.
- [ ] **Step 5: Commit** `feat(venue): schema v2: seat types, variants, aisle widths, hall box`

### Task 2: Hall layout engine and layout export

**Files:**
- Create: `src/venue/hall.ts`, `scripts/export-layout.ts`
- Modify: `package.json` (script `export:layout`: `tsx scripts/export-layout.ts`; add devDependency `tsx`)
- Test: `tests/unit/hall.test.ts`

**Interfaces:**
- Consumes: `Venue`, `Layout` (Task 1), `kit.hall.stairRail` and `kit.hall.mounts` (Task 1).
- Produces: `layoutHall(venue: Venue, layout: Layout): HallLayout` with
  `HallLayout = { placements: Placement[]; bands: Band[]; flights: Flight[] }`,
  `Placement = { module: string; position: Vec3; rotationY: number; scale: Vec3 }` (engine space),
  `Band = { tierId: string; row: string; centreZ: number; inner: number; outer: number; halfAngle: number; height: number }` (curved step under a row),
  `Flight = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; risers: number }` (straight stair, climbs toward +z).
- Port of `art/kit/vignette.py` placement rules (the review hall the owner approved): wall panels (2 rows), cove strips, speakers, exit signs + doors (front corners at floor, back corners on the top tier), stage segments, baffle segments (top run on the screen arc + sides), mask tracks, back-wall panels, projection ports, ceiling clouds + air grilles, row markers on every `blockStart`/`blockEnd` seat (aisle side), step lights + aisle half-steps per row, side-aisle flights with a landing up to the highest tier, per-tread rail pieces on both edges + posts (`postEvery`), centre steps between raised rows with a rail. Positions convert Blender (X, Y, Z) -> engine (x = -X, y = Z, z = Y) as in vignette.py's header.
- Produces (`export:layout`): writes `art/out/layout/grand-cinema.json` = `{ seats: Seat[] with eye points, hall: HallLayout }` for the plan-3 inspector (spec: one source of seat positions).

- [ ] **Step 1: Write failing tests** (`hall.test.ts`, grand-cinema): every `placement.module` is in `kit.hall.modules`; every flight has riser `(y1-y0)/risers` in [0.15, 0.178] m and tread >= 0.28 m and at most 16 risers between landings; each side flight has rail pieces on both edges (count per edge = risers - 1 + landing + top extension); row markers = number of `blockStart` + `blockEnd` seats; no placement outside `|x| <= hall.width/2 + 0.2`, `z <= hall.backZ + 0.2`, `y <= hall.height`; `layoutHall` is deterministic (two calls deep-equal).
- [ ] **Step 2: Run** `pnpm test hall` - Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `layoutHall` and the export script.
- [ ] **Step 4: Run** `pnpm test && pnpm export:layout` - Expected: PASS; JSON written with 240 seats.
- [ ] **Step 5: Commit** `feat(venue): hall layout from the venue JSON + export:layout`

### Task 3: LOD policy and recline poses (pure)

**Files:**
- Create: `src/venue/lod.ts`, `src/venue/recline.ts`
- Test: `tests/unit/lod.test.ts`, `tests/unit/recline.test.ts`

**Interfaces:**
- Produces: `assignLods(seats: Seat[], eye: Vec3, policy: LodPolicy, selectedId?: string): Uint8Array` (index = seat index, value 0 hero / 1 / 2). Hero = selected seat + its 3 nearest seats (by horizontal distance to the selected seat); if nothing is selected, no heroes. LOD1 if horizontal distance eye-seat < `lod1Within`, else 2.
- Produces: `reclinePose(t: number): { back: Mat4; footrest: Mat4; linkage: Mat4 }` local to the seat origin, from `kit.recliner.hinges` and `pose` (rotate about the node's +X by `backRotX`/`footrestRotX` lerped, footrest + linkage translate by `footrestSlide * t`); `Mat4` = `number[16]` column-major (three's layout). `reclineEye(t)` = `eyeOffset("recliner", t)`.

- [ ] **Step 1: Write failing tests:** `lod.test.ts`: on grand-cinema, every seat gets exactly one level; with `selectedId` K4 there are exactly 4 zeros and K4 is one; worst-case viewer over all seats, using manifest tris, stays <= 150000 - 25000 (hall allowance) and matches `art/tests/test_export_kit.py`'s K4 result within 1%. `recline.test.ts`: `reclinePose(0)` back = translation to `hinges.back`, no rotation; `reclinePose(1)` back rotates -50 deg about X; footrest -82 deg and translated by `footrestSlide`; linkage = footrest translation without rotation; the reclined eye is >= 0.25 m in front of the reclined back's plane (spec clearance).
- [ ] **Step 2: Run** `pnpm test lod recline` - Expected: FAIL.
- [ ] **Step 3: Implement** both modules (no three imports; small mat4 helpers).
- [ ] **Step 4: Run** `pnpm test` - Expected: PASS.
- [ ] **Step 5: Commit** `feat(venue): LOD policy and recliner poses`

### Task 4: Kit loader with fallback

**Files:**
- Create: `src/scene/kit/useKit.ts`, `src/scene/kit/kitParts.ts`
- Modify: `src/scene/VenueScene.tsx` (Suspense + error boundary around the kit; fallback = phase-1 `SeatInstances` + `Room`)
- Test: `tests/unit/kitParts.test.ts`, `tests/e2e/kit-load.spec.ts`

**Interfaces:**
- Produces: `useKit(): Kit | null` (drei `useGLTF` with meshopt for the three GLBs, cached); `Kit = { standard: SeatKit; recliner: SeatKit; hall: Record<string, Part[]> }`, `SeatKit = { lod: Record<0 | 1 | 2, Record<string, Part[]>> }` keyed by node name from `manifest.<type>.lodMeshes`, `Part = { geometry: BufferGeometry; material: Material; local: Matrix4 }` (one per glTF primitive; `local` = node transform relative to the seat/module origin).
- Produces: `splitNodes(root: Object3D, names: string[]): Record<string, Part[]>` in `kitParts.ts` (pure three, testable in Node): finds each named node, collects its mesh primitives (node + children), bakes child transforms into `local`; throws naming the missing node.
- Loader settings: glow-mask and gold base-colour textures loaded separately (`kit.*.glowMask`, `variants.gold`) with `colorSpace` `NoColorSpace` / `SRGBColorSpace`; hero materials `vertexColors = true`.

- [ ] **Step 1: Write failing tests:** `kitParts.test.ts` builds a synthetic scene (node with two child meshes, one offset) and asserts two Parts with the offset in `local`, and a clear error for a missing name. `kit-load.spec.ts`: (a) normal load: `__focalpass.kit()` reports `{ standard: 3 LODs, recliner: 3 LODs, hallModules: 18 }`; (b) with `page.route("**/models/kit/**", r => r.abort())` the page still shows seats (`__focalpass.seatMeshes() > 0`) and the 2D grid toggle works.
- [ ] **Step 2: Run** `pnpm test kitParts` and `pnpm e2e kit-load` - Expected: FAIL.
- [ ] **Step 3: Implement**; add `kit()` to the test hooks.
- [ ] **Step 4: Run** both - Expected: PASS.
- [ ] **Step 5: Commit** `feat(scene): load the Blender kit with a phase-1 fallback`

### Task 5: Seats from the kit: instancing, LODs, variants, status glow, picking

**Files:**
- Create: `src/scene/seats/SeatField.tsx`, `src/scene/seats/seatMaterial.ts`, `src/state/occupancy.ts`
- Modify: `src/scene/VenueScene.tsx` (SeatField replaces SeatInstances when the kit loaded), `src/state/view.ts` (`recline: number` 0..1 + `setRecline(t)`), `src/components/SeatGrid.tsx` (sold seats shown dark, still tappable)
- Test: `tests/unit/occupancy.test.ts`, `tests/e2e/seats-kit.spec.ts`

**Interfaces:**
- Consumes: `Kit` (Task 4), `assignLods`, `reclinePose` (Task 3), `Seat` fields (Task 1).
- Produces: `demoOccupancy(layout: Layout, seed = 7): Occupancy` with `Occupancy = { eventId: string; seats: Record<string, "available" | "sold"> }`, about 55% sold (0.50-0.60), deterministic per seed (spec builder's call).
- Produces: `patchSeatMaterial(material: Material, opts: { goldMap?: Texture; glowMask?: Texture }): Material` - `onBeforeCompile` adds instanced attributes `instanceVariant` (float, 0 silver / 1 gold -> samples `goldMap` instead of `map`) and `instanceStatus` (vec3, emissive = status colour x glow mask; on hero `M_Glow` primitives emissive = status colour).
- SeatField draws, per tier and LOD level, one InstancedMesh per part primitive; recliner back/footrest/linkage instance matrices = seat matrix x `reclinePose(t)` where `t` is the store's `recline` for the selected seat (others upright); `SM_SeatStd_ArmEnd*` only for `blockEnd` seats. LODs reassign when the camera has moved > 0.5 m or the selection changed (not every frame). Picking: raycast any seat InstancedMesh -> instance -> seat id via a per-mesh index array; drag > 6 px does not pick (phase-1 rule).

- [ ] **Step 1: Write failing tests:** `occupancy.test.ts`: same seed -> same map; sold share in [0.50, 0.60]; keys = all seat ids. `seats-kit.spec.ts`: overview has 0 hero instances; selecting K4 gives exactly 4 hero instances and `instancesTotal() == 240` after selecting A1, K4, F9, A1 quickly (Review Focus 2); clicking a recliner footrest pixel (via `seatScreen`) selects that seat, a drag over it does not (Review Focus 3); a sold seat opens seat view and `seatStatus(id) == "sold"` in both 3D hooks and the grid (Review Focus 5); `setRecline(1)` on K4 moves that seat's back instance and the camera eye to `reclineEye(1)` within 1.5 s.
- [ ] **Step 2: Run** `pnpm test occupancy` and `pnpm e2e seats-kit` - Expected: FAIL.
- [ ] **Step 3: Implement**; camera pose uses `eyeOffset(seat.seatType, recline)` (replace `EYE_HEIGHT` in `seatPose`), easing 1.2 s; add hooks `instancesTotal()`, `heroInstances()`, `seatStatus(id)`, `setRecline(t)`.
- [ ] **Step 4: Run** `pnpm test && pnpm e2e` - Expected: PASS (update phase-1 e2e only where seat geometry legitimately changed).
- [ ] **Step 5: Check** 1440x900, 360x640, 390x664 screenshots (`SHOT_DIR=... pnpm exec playwright test tests/e2e/screenshots.spec.ts`); **Commit** `feat(scene): kit seats with LODs, Silver/Gold, status glow and recline` (UX laws in the body: Von Restorff for the selected-seat accent, Doherty threshold for LOD swaps without flicker).

### Task 6: Hall from the kit

**Files:**
- Create: `src/scene/hall/Hall.tsx`, `src/scene/hall/bandGeometry.ts`
- Modify: `src/scene/VenueScene.tsx` (Hall replaces Room when the kit loaded), `src/scene/Screen.tsx` (screen sits in the baffle frame; unchanged maths)
- Test: `tests/unit/bandGeometry.test.ts`, `tests/e2e/hall-kit.spec.ts`

**Interfaces:**
- Consumes: `layoutHall` (Task 2), `Kit.hall` (Task 4).
- Produces: `bandGeometry(band: Band): BufferGeometry` (curved step, reuses phase-1 `riserGeometry` maths) and `flightGeometry(f: Flight): BufferGeometry` (stepped solid + nosing strips as a second group); shell (floor, side walls, back wall, ceiling, screen wall) as plain boxes from `venue.hall`. Materials: carpet = `M_Carpet` (in hall_kit.glb via `SM_StageSegment`), shell = `M_AcousticFabric`, nosing = `M_MetalDark`.
- Static modules: one InstancedMesh per module primitive (`frustumCulled` on, bounding sphere computed once); rail pieces scaled per `Placement.scale`.

- [ ] **Step 1: Write failing tests:** `bandGeometry.test.ts`: a band's bounding box matches its radii/angle/height (+-1 cm); a flight has `risers` top faces at the right heights. `hall-kit.spec.ts`: `__focalpass.hallInstances()` per module equals `layoutHall` counts; overview screenshot is not blank (mean luminance > 0.02).
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement**; hook `hallInstances(): Record<string, number>`.
- [ ] **Step 4: Run** `pnpm test && pnpm e2e hall-kit` - Expected: PASS.
- [ ] **Step 5: Screenshots at the three sizes; Commit** `feat(scene): premium hall generated from the venue` (UX: Jakob's law - the hall reads as a real cinema).

### Task 7: Lighting states

**Files:**
- Create: `src/venue/lighting.ts`, `src/scene/HallLights.tsx`
- Modify: `src/state/view.ts` (`lighting: LightingState`, `setLighting`), `src/scene/VenueScene.tsx`, `src/scene/Screen.tsx`
- Test: `tests/unit/lighting.test.ts`, `tests/e2e/lighting.spec.ts`

**Interfaces:**
- Produces: `type LightingState = "preshow" | "trailers" | "film"`; `lightingValues(state): { ambient: number; house: number; coveEmissive: number; cloudEmissive: number; screen: number; spill: number }` (three units; starting ratios from `art/kit/vignette.py` LIGHT_LEVELS: house 1 : 0.18 : 0, cove 1 : 0.44 : 0.14, cloud 1 : 0.32 : 0.06, screen 0.32 : 1 : 1, spill 0.35 : 1 : 0.7); `blendLighting(a, b, k)` for the 1.2 s eased transition. Egress lights (step lights, rail LEDs, exit signs, row markers) keep their emissive in every state.
- HallLights uses at most 4 real lights (phones): one hemisphere/ambient, two house spots, one screen spill; coves/clouds are emissive only.

- [ ] **Step 1: Write failing tests:** `lighting.test.ts`: house and cove strictly decrease preshow -> trailers -> film; screen strictly greater in trailers/film than preshow; `blendLighting(a,b,0) == a`, `(…,1) == b`. `lighting.spec.ts` (spec "Lighting" check, at F9 seat view): screen-region mean luminance in (0.55, 0.97) in every state (not clipped, not dark); seat-region mean luminance film >= 0.02, preshow > film; exit-sign pixel stays green in film.
- [ ] **Step 2: Run** - Expected: FAIL.
- [ ] **Step 3: Implement**; tune values until the e2e passes; hooks `setLighting(state)` and `lighting()`.
- [ ] **Step 4: Run** `pnpm test && pnpm e2e lighting` - Expected: PASS.
- [ ] **Step 5: Commit** `feat(scene): pre-show, trailers and film lighting states`

### Task 8: Budgets, fallbacks and cleanup

**Files:**
- Modify: `tests/prod/perf.spec.ts`, `AGENTS.md`, `TODO.md`; delete `src/scene/geometry.ts` `seatGeometry` only if no fallback uses it (it does: keep)
- Test: `tests/prod/perf.spec.ts`

**Interfaces:**
- Consumes: everything above; worst seat = the seat maximising `assignLods` triangles (computed in the test from the manifest, not hard-coded).

- [ ] **Step 1: Write failing tests** (`perf.spec.ts`, production build, 390x664 and 1440x900): in overview and in seat view of the worst seat, `renderer.info.render.triangles <= 150000` and `renderer.info.render.calls <= 60` (Review Focus 4); transferred bytes for `/models/kit/` <= 2 MB; context-lost event falls back to the grid (phase-1 behaviour kept).
- [ ] **Step 2: Run** `pnpm e2e:prod` - Expected: FAIL where budgets are exceeded (fix by merging hall primitives per material or tightening culling, not by raising the caps).
- [ ] **Step 3: Implement** fixes; update `AGENTS.md`: replace "Clean look: plain shapes ... No textures, crowds or video until phase 6" with "Seats and hall come from the Blender kit (`public/models/kit`, rebuilt by `pnpm art:build`); no crowds or video until phase 6"; TODO.md: plan 2 status, measured tris/calls.
- [ ] **Step 4: Run** `pnpm test && pnpm e2e && pnpm e2e:prod && pnpm typecheck && pnpm lint` - Expected: all PASS.
- [ ] **Step 5: Commit** `chore: phase budgets for the kit scene, docs`

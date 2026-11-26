# FocalPass: seat kit, premium hall and seat inspector

Date: 2026-11-27. Owner: Vibhanshu Pandey. Status: approved by owner 2026-11-27.
Builds on: `2026-11-25-focalpass-design.md` (phase 1, done) and the pitch-site opening discussed 2026-11-26.

## Intent

The signature of FocalPass is the view from your seat: a live engine that builds any venue from a JSON file and puts you at any seat's eye level. Today the seats are two boxes and the room is bare, so the view does not look like a real premium cinema. This work makes the cinema look real and premium, adds recliners that open and close (the view changes when you recline), and adds a way to check every seat's view before a visitor sees it.

The seats must look premium and real, but they are a supporting part, not the headline. Time goes to the view first.

## Goals

1. **Seat kit**, modelled in Blender by committed Python scripts, exported as GLB:
   - **Standard seat** (Silver, Gold): sculpted fabric cushion and back, padded armrests with cupholders, row/number plate.
   - **Recliner** (premium rows): stitched leather, walnut armrest tops, three moving parts (base, back, footrest) on hinges, so it can be shown upright or reclined, and animated between the two.
   - **Status glow**: seat availability is shown by the seat itself (a light texture through perforations or piping): available = soft white, selected = accent colour, sold = dark. Replaces the flat category colours in the 3D view. The 2D seat grid keeps its colours.
2. **Premium hall kit**, same pipeline: fabric acoustic wall panels, cove light strips, aisle step lights, screen masking curtains, carpet, wall speakers, green exit signs. The engine places these from the venue JSON; no hand-placed per-venue model.
3. **Three lighting states**: pre-show (house lights up), trailers (dimmed), film (dark, screen is the main light). Visitors can switch between them in seat view.
4. **Recline toggle** in seat view: Upright / Reclined. The camera eases to the reclined eye position and pitch.
5. **Other moviegoers** on/off: simple seated silhouettes in sold seats, so a visitor sees whether a head blocks the screen.
6. **Picture on the screen** (our own image, not film footage) with a **Scope / Flat** switch (2.39:1 vs 1.85:1 masking), so visitors judge image size, not a blank rectangle.
7. **Seat inspector** (Blender script, also runnable headless over every seat): pick a seat by id or by clicking it; it reports sightline, viewing angles, camera path physics, clearance, lighting, and renders the view, upright and reclined. A batch run writes a report for all seats.
8. **Seat scores** from the inspector, shown on the seat map (for example "best view in Gold").
9. **Accessibility markings**: wheelchair spaces, companion seats, aisle seats.
10. Phones stay first-class: 60 FPS target on a mid-range phone, 390 px wide.

## Non-goals

Sound sweet-spot marking (later). Photoreal fabric simulation. Per-venue baked whole-room lighting. Real cinema chains' exact seat designs. Booking backend changes (phase 3).

## Anti-goals

- Copying a brand's trade dress: logos, names, signature colour schemes or a specific auditorium's look. Industry research is fair to use: the owner asked (2026-11-27) to take the best of PVR/IMAX practice, so numbers and principles (SMPTE/THX/IMAX viewing geometry, premium-format seat pitch, recliner dimensions, lighting levels) follow published standards and real premium formats, chosen by the builder.
- A heavy scene that drops below 60 FPS on a mid-range phone or takes long to load.
- Looking like a game asset pack: plastic materials, uniform lighting, no wear.
- Claims the inspector cannot back with numbers.

## Constraints

- Blender 5.3 via the MCP connection or headless; every model is built by a script committed to the repo (`art/`), so it can be rebuilt. No hand edits that a script cannot reproduce.
- Free tools only. No paid generators (Meshy, Hyper3D). No downloaded third-party models.
- Stack stays: Next.js, React Three Fiber, drei, three 0.187, zustand. One InstancedMesh per part per tier (draw calls stay flat as seats grow).
- Units: metres. Engine convention: y up, z = distance from screen (see `src/venue/layout.ts`); Blender is z up, so the export converts axes (glTF exporter +Y up).
- Every UI change checked at desktop 1440 and phones 360x640, 390x664; UX laws named per UI decision.
- Push only when the owner asks. No hosting until all phases are done.

## Approaches

- **A. Kit of parts modelled in Blender, placed by the engine (chosen).** Seats and hall modules are built once by scripts, detail baked to textures, exported as small GLBs; the engine instances them from the venue JSON. Premium look, fast on phones, keeps "every venue is generated from a file", and the arena and stadium reuse the kit.
- B. Bake the whole room in Blender. Best lighting realism, but each venue becomes a fixed model; breaks the generated-venue claim and cannot be reused.
- C. Free downloaded models. Fastest, but quality and licences vary, not tuned for phones, and not the owner's work.

## Decided

- Approach A. Improvements 1-4 from the 2026-11-26 list (moviegoers, screen picture + masking, seat scores, accessibility). Sound sweet spot later.
- One seat design in two versions (standard, recliner); no concept rounds.
- Recliners are in tier `recliners` (rows K, L) of `grand-cinema.json`.

## Seat geometry and recline (numbers the build must meet)

| | Standard | Recliner upright | Recliner reclined |
|---|---|---|---|
| Eye point above row floor | 1.15 m | 1.12 m | about 0.95 m |
| Eye point fore/aft vs seat origin | 0 | 0 | about 0.30 m back |
| Head pitch | 0° | 0° | 15-20° up |
| Footrest reach in front of seat front | - | 0 | about 0.5 m |
| Back recline angle | fixed ~100° | ~100° | ~150° |

The engine reads eye offsets per seat type from one constants module, not hard-coded in the camera code. Recline animation on the site: about 1.2 s eased (a real motor takes 8-10 s; this is a UI preview, not a simulation).

## Seat inspector checks

| Check | Method | Pass |
|---|---|---|
| Sightline (C-value) | vertical clearance of the eye line to the screen's bottom edge over the head of the seated person in the row in front (head top 0.12 m above their eye) | C ≥ 60 mm (good ≥ 90 mm); report per seat, upright and reclined |
| Vertical angle | angle from eye to top of screen | ≤ 35° |
| Horizontal angle | angle the screen width fills | report; flag < 30° (too far) and > 60° (too close) |
| Off-centre angle | angle between seat-to-screen-centre line and screen normal | flag > 30° |
| Camera path | `film-shot-language/scripts/camera_check.py` on the fly-in to that seat | no speed, acceleration, zoom or clearance failure |
| Clearance | camera to seat back, armrests, headrest | ≥ 0.25 m |
| Footrest walkway | extended footrest to the seat in front | ≥ 0.30 m (flag otherwise: the row pitch is too short) |
| Lighting | mean luminance of the screen region in the seat render per lighting state | not clipped, not near black |
| Phone budget | triangles and draw calls for the whole venue | ≤ 150k tris, ≤ 60 draw calls (builder may refine with measurements) |

Output: one JSON per seat plus a CSV/JSON summary for all seats, and a render per seat on request. Scores for the site come from this summary.

## Performance budget

- Standard seat ≤ 2.5k tris, recliner ≤ 4k tris (all parts), plus a far LOD ≤ 300 tris.
- Textures: one shared 1024 px ORM + base colour + normal atlas per seat type, KTX2/WebP.
- GLB per kit part after compression ≤ 300 KB; total kit ≤ 2 MB.
- Status glow and lighting states are shader/uniform changes, not new meshes.

## Builder's calls (from the review, owner can override)

- **Seat status before phase 3:** a deterministic demo occupancy fixture (seeded, about 55% sold), shaped like the phase 3 event model (`{ eventId, seats: { [seatId]: "available" | "sold" } }`) and read through one store, so phase 3 swaps the source, not the consumers.
- **Inspector occupancy:** sightline checks assume the seat in front is occupied by an upright person (worst case), for upright and reclined viewers alike. Scores use this worst case.
- **Triangle budget:** the 150k venue cap is hard. Three LODs: hero (standard ≤ 2.5k, recliner ≤ 4k) only for the selected seat and its neighbours in seat view (≤ 12 instances); mid (≤ 700 tris, normal-mapped from the hero) is the everyday seat; far (≤ 150 tris) beyond about 15 m. The arena and stadium use mid and far only.
- **Screen and masking:** `screen` in the venue JSON is the physical surface (16 x 7 m, 2.29:1). Constant-height masking: Scope image 16 x 6.69 m (thin top/bottom borders), Flat image 12.95 x 7 m (side curtains close in). The inspector reports per format; scores use Scope.
- **Silver vs Gold:** same seat shape; Gold gets a richer fabric and bronze piping through a per-instance material variant (one atlas, one attribute).
- **One source of seat positions:** a `pnpm export:layout` script writes seats, eye points and hall module placements from the TypeScript engine to JSON; the Blender inspector reads that file and never re-implements layout. Scores are written to `src/venue/scores/<venue>.json` by a scripted Blender run and committed; `pnpm build` does not run Blender.
- **Score formula:** 0-100, documented in the inspector: C-value (40%), vertical angle (20%), horizontal angle closeness to 45° (20%), off-centre angle (20%); ranked within category and across the venue.
- **Fly-in:** the site's seat fly-in becomes an explicit eased path (shared TS module, sampled to JSON for the inspector) instead of the camera-controls damping, so Blender replays exactly what the site plays, at desktop (16:9) and phone (9:19.5) aspects. `camera_check.py` is copied into `art/tools/` so the repo rebuilds without the global skill.
- **Venue adapts to the recliner:** `grand-cinema.json` may change (recliner row spacing, rake, baseZ, back-wall distance) until the footrest walkway and back clearance pass. The kit is not shrunk to fit the old numbers.

## Left to the builder

Exact shapes and proportions within the numbers above, material values, texture layout, the hinge implementation in three.js (separate instanced parts vs skinning), the inspector's file layout and CLI, how the screen picture is made (our own render or graphic), silhouette style for moviegoers, lighting-state values, LOD switch distance, and which seats count as accessible in `grand-cinema.json` (schema extension).

# FocalPass: where we are

Updated 2026-12-23. **Resume here.**

**2026-12-23 (branch fix/seatmap-colours-and-minors, not committed yet):** seat map colours: silver was grey and recliner red, both read as "taken" on Indian ticket apps, so silver is now teal #4fb3a0 and recliner violet #a07ae0 (venue JSON; scores venueHash updated, layoutHash unchanged, TS and Python hashes agree). Sold seats are dark with a diagonal strike (not colour alone), and every seat grid, including the phone sheet, has a key: prices, Sold, Your seat, wheelchair, companion. The view bar says "Sold, preview only" on a sold seat. Row F Seat 9 (opening seat, "your view" stop) was sold in the demo: DEMO_FREE keeps it available, sold count unchanged. Phone sheet scrolls the tab strip so the open tab is in view. Row F card now says "A bit close to the screen. Now you know, before you pay." Minors done: tourState tests use 4 cards, HallLights exposure ease returns once settled, long useTour comment wrapped, mouse-click test waits for a raycast hit on F-11 before clicking (it did not fail in 20 runs today, cause not reproduced). Verified: 186 unit, full e2e 289 passed 0 failed, 8 prod. Not done: no-WebGL stills not regenerated (one audience silhouette moved off F-9; colours are not in them); HONEST_WIDTH and exposure ceiling guards left as they are.

**2026-12-22:** PR #1 merged (2026-12-19). Fixed the Your turn pick race: a seat the visitor picks cancels the stop still waiting on BEAT_SETTLE_MS (useTour store subscription); new e2e picks on the frame the controls return. 185 unit, showcase-tour 71 passed.

**2026-12-18 showcase polish DONE (spec docs/superpowers/specs/2026-12-18-showcase-polish-design.md, plan docs/superpowers/plans/2026-12-18-showcase-polish.md, ledger .superpowers/sdd/2026-12-18-showcase-polish/progress.md):** tour is four stops: Row L Seat 6 (best, reclined) first, Row A Seat 11 (too close), Row F Seat 9 (your view), Your turn back on L-6 with the controls. The facts card and its screen asset are gone, so the borrowed figures are closed: "~0 refund requests" (football club) and the "1 tier" wording no longer exist. The stats row was already gone in v2. L-6 read dark because the film lights leave the hall black around the picture: Row L stops (best seat and Your turn) now lift the hall exposure to 3 (BEST_SEAT_EXPOSURE, src/showcase/tour.ts; picture, camera and lens untouched, so the farther screen is still honestly smaller). A seat picked at Your turn, Back, or the top puts it back to 1; /cinema never changes it. No-WebGL stills in public/showcase regenerated (WebP q82). Verified: 185 unit, full e2e on desktop/phone-360/phone-390 (1 known flake, below), 8 prod (worst tour stop L-6: 54 calls desktop, 45 phone-390).
- Still the owner's: look at the new best-seat stills/exposure and say if 3 is too bright or too dim.
- **2026-12-22 real-phone check DONE** (OnePlus Nord CE 2 Lite, Adreno 619, Chrome, 360 px, prod build over adb): opening plays 50-60 fps (one 67 ms hitch at the film-to-live handoff), live overview at rest 44 fps, tour flights ~60 fps with 50-80 ms hitches at each stop start, L-6 reads clearly. Found and fixed the same day: SKIP overlapped START THE SHOW at 360/390 px; the Row F card sat over the view bar and seat map at Your turn (desktop); "Tap" shown to mouse users; **Seats -> 3D lost the WebGL context on the phone** (hiding a live canvas, display:none or visibility:hidden, then showing it loses the context ~2.3 s later, 3/3; covering it does not, 4/4; Seats now covers the 3D view). Seat colours, sheet tab and Row F text: fixed 2026-12-23 (above). Flaky: cinema-3d "clicking a section then a seat with the mouse works" fails ~1 in 3 with or without the 2026-12-22 changes. The seat-view dock is a sideways-scrolling strip at 360 px (by design; Lights/Picture/Audience are off-screen until swiped).
- Parked minors: tourState unit tests still use 3-card arrays; the e2e geometry floor (HONEST_WIDTH) and the unit exposure ceiling (<= 4) are thin guards; the per-frame exposure ease in HallLights has no early return once settled; one over-long comment line in src/showcase/useTour.ts.
- Next: phase 2.

**2026-12-06 (evening) showcase v2 BUILT (owner feedback after using v1; spec docs/superpowers/specs/2026-12-06-showcase-v2-design.md, plan docs/superpowers/plans/2026-12-06-showcase-v2.md):** home lands on the overview (screen: "SCROLL TO TAKE A SEAT", cue "Scroll for the tour"); scrolling back up returns there; tour = Row F, Row A, Row L (recline), the three figures on the cinema screen (sources on the card; phones get a compact card under the screen), "Your turn" on the screen with the controls back (no button); Back during the tour; footer only. Screen cards: python art/opening/screen_cards.py. Seat grid no longer runs under the 3D/Seats switch or the top bar. Found + fixed: a 0.9 s shader-compile freeze at the first stop (the seat view is now drawn once behind the boot screen). Verified: 185 unit, 260 e2e (0 failures), 8 prod. Final review (Opus): 3 important fixed. Open for the owner: the four story items from the v1 review (F-9 flagged "very close", A-11 looks better than L-6, "~0" from a football club, "1 tier" wording).

**2026-12-06 showcase page + camera inside the theatre BUILT (spec docs/superpowers/specs/2026-12-06-showcase-page-design.md, plan docs/superpowers/plans/2026-12-06-showcase-page.md; rulings are in the final report of 2026-12-06 and the commit messages).**
- Camera never leaves the hall (owner): overview/section views are chosen inside (src/venue/bounds.ts bestView), orbit/zoom stop at invisible walls, fly-in arcs capped at the ceiling. Portrait phones' overview shows ~77% of seats (rows under the camera drop out).
- Home below the opening: 3-seat guided tour over the pinned live hall (F-9, A-11 too close, L-6 reclining), why it matters (3 linked figures from other products), Your turn, signature. Home: wheel and one finger always scroll the page; two fingers look around on phones. No-WebGL stills in public/showcase (rewrite: STILLS=1 SHOT_DIR=<dir> pnpm exec playwright test showcase-stills --project=desktop --project=phone-390, then WebP).
- Verified: 185 unit, 235 e2e (the known-flaky opening timing tests aside), 8 prod budget (worst tour seat L-6: 54 calls / 125k tris desktop). Final review (Opus): 3 important fixed (real-wheel flick flew twice, tour behind the seat grid, mobile address bar), 4 minors deferred: recline timer, focus drops to body when tour hides controls, iOS<16 touch scroll during the opening, memo key on raw aspect.
- Open for the owner (design review): beat 1 F-9 is itself flagged "very close"; the bad seat A-11 looks the most cinematic while the best seat L-6 is dark and small; the tail after the hall is a plain stats row + button; "~0 refund requests" is from a football club and "1 tier" reads awkwardly.

**2026-12-06 music = "fanfare" (owner: the violin felt sad, people should feel happy picking a movie).** From the seam: Reg1n0ld riser (500656) builds to the title, Empiremonkey triumph horns (592096) land their chord on it. Other auditions kept in build_audio CUES (epic, celebration, trailer, none) and art/out/opening/audition. Rebuild: `python art/opening/build_audio.py [--audition]` (DEFAULT_MUSIC). Picked from descriptions + measurements; owner to confirm by ear on the site.

**2026-12-06 parked items fixed (owner picked A: faster pan, keep 4.0 s):**
- Port pass: the look now turns f60-83 (16:9) / f58-83 (portrait) with a smootherstep ease (was f54-96), so the camera goes through the port looking within 7 deg of the beam (was 37-60 deg off, a blur past the side wall). The whip moved to ~3.0-3.2 s in the booth: peak pan ~273 deg/s (test cap now 300), lens still held 7 frames after the strike. New test test_looks_down_the_beam_through_the_port.
- Hall beam: live beam now lasts the whole ride (4 s, fades from 3.0 s). Seam level (0.06) while the camera is inside the cone, rising to 0.5 with a much gentler length falloff once the camera drops out under it, so the shaft reads overhead to the screen (beamRide.ts portBeamOutside / portBeamSide). Seam unchanged.
- Seam luma flake (phone 390): portrait film read 0.049 vs live ~0.078 (gap at the 0.03 limit, ~1 fail in 6). Hall exposure is per aspect now (HALL_EV portrait +0.2); gap ~0.01, 6/6.
- Verified: 168 unit, 55 opening art tests, 68 e2e opening (16 skipped), 6 prod budget. Repo pushed to private VibhanshuPandey/focalpass.
- Still open: real-phone check (owner), sound notes (owner has not listened on the site yet).

**2026-12-06 opening sound v2 DONE (owner picked violin 377258b): silence beat at 2.0-2.5 s (faint bed, not digital silence), boom with the strike, whoosh at the port, hum low-passed 8000 to 600 Hz port to seam, one `music` layer (violin + swell + chord + low hit) from the seam. Rebuild: `pnpm art:audio` (`-- --audition` rebuilds the 4 audition mixes in art/out/opening/audition; `--violin <id>` picks another phrase; sources via `python art/opening/fetch_sounds.py`, needs FREESOUND_API_KEY). Open: nobody has listened on a real phone; boom 150550 and the Casio-synth pad under the violin were chosen by measurement only; the pad is a synth under a real violin. Ledger: .superpowers/sdd/2026-12-06-opening-sound/progress.md.**

**2026-12-05 owner watched v3 + fixes: "looks fine for now". Parked (later, if needed): port pass at ~3.5 s is a blurred whip past the side wall (should look down the beam), hall beam too faint to see, flaky desktop seam e2e under load, real-phone check, push needs a remote. Next: sound redesign.**

## Opening v3: one unbroken shot led by the light (2026-12-04/05) - BUILT + 4 fixes done 2026-12-05, owner to watch

Owner on v2: after the projector reveal, "show the proper transition, like light going, cinematic like Nolan". Spec `docs/superpowers/specs/2026-12-04-opening-light-transition-design.md`, plan `docs/superpowers/plans/2026-12-04-opening-light-transition.md`, ledgers `.superpowers/sdd/2026-12-04-opening-light-transition/progress.md` and `.superpowers/sdd/2026-12-05-opening-v3-fixes/progress.md` (every ruling, measured numbers, review stills in its `stills/`).
- Film 4.3 s, one camera: reel -> pull-back -> booth light off (2.0 s) -> lamp strike with lamphouse leaks (2.5 s) -> camera swings on along the beam and follows it out through the port -> exactly the live port pose at 4.0 s (moving at 1 m/s) -> 0.3 s overlap. Page crossfades into the live hall; letterbox bars (2.39:1 desktop, 1:1 phone) open into the hall.
- **Four fixes (owner approved 2026-12-05):** (1) the port pass (3.25-3.64 s) now coincides with the bars opening (3.3-3.8 s, was 0.6 s early) and the shaft stays in the visible window from the strike to the port; (2) look pass: soft dusty beam (drifting dust, brightest at the lens), spot 14 -> 10 deg with a soft falloff so it no longer clips the port edge (the hotspot), softer leaks + spill light + compositor bloom; (3) the beam carries on past the port in the render, and the live hall has a matching faint beam (one additive mesh, +1 draw call, only for the first second, removed after; 45 vs 44 calls at the ride start on desktop, 30 vs 29 on phones); (4a) swing is now one C2 spline at <= 1.6 m/s^2 (was ~4), peak pan 137 deg/s; (4b) 2.39:1 letterbox, shot 1 reframed so the whole reel fits the band on 16:9 and 16:10.
- Tests: 164 unit, 132 art (27 opening shots), 68 e2e opening (16 skipped by design) + 6 prod perf/budget, all green on the last runs. The seam-luma and 'late scene' e2e tests are timing-sensitive: 3 of ~8 full runs had 1-6 desktop seam failures that pass alone (see ledger).
- Rebuild: `pnpm art:opening` (~25 min), frames in art/out/opening. Review shots: `SHOT_DIR=<dir> pnpm exec playwright test opening-shots`.
- Open: pan peaks at 137 deg/s because the camera passes ahead of the lens (a 4.5 s seam would halve it, ripples into audio and beats); the live hall beam is very faint (peak opacity 0.06, tuned to the seam brightness); the whole reel is in frame only to f43 (16:9) / f26 (portrait), was f48; check on a real phone (video stall in headless 360 px at 3.0-3.8 s, ray-marched beam cost on a phone GPU unmeasured).
- Next after that: the sound redesign.
- Push: owner asked to push 2026-12-05 but the repo has no remote. Ask whether to create a private GitHub repo (VibhanshuPandey) and push.


## Opening v2: real reel + pull-back (2026-12-04) - DONE

Owner's note on v1: the reel should be visible and look real, start turning, the camera moves into position as it turns; rest as before. Spec `docs/superpowers/specs/2026-12-04-opening-reel-design.md`, plan `docs/superpowers/plans/2026-12-04-opening-reel.md`, ledger `.superpowers/sdd/2026-12-04-opening-reel/progress.md`.
- Reel rebuilt as a real 35 mm reel (6 teardrop windows, brushed flanges, wound film visible), mounted from frame 1 (the poster), spins up on the press (0.8 rev/s).
- Shot 1: whole reel face-on -> eased crane pull-back round the operator side to a 3/4 view of the projector (reel, body, lens) -> cut to the dark beat (joining into the beam stared at the booth wall). Rest unchanged.
- Sound: clack removed; the press is the projector recording's own switch click.
- Final review Opus + Codex: 5 fixes, 4 minors deferred (ledger).

**Next:** owner watches v2 (`pnpm dev` -> http://localhost:3100, clear localStorage `focalpass.opening.seen` to replay). Then the **sound redesign** (owner: "sound can be better"): ask what they want to hear first.


## Pitch-site opening (2026-12-03/04) - DONE

Spec `docs/superpowers/specs/2026-12-03-opening-design.md`, plan `docs/superpowers/plans/2026-12-03-opening.md`, ledger with every ruling `.superpowers/sdd/2026-12-03-opening/progress.md` (git-ignored).
- Home page `/` = the 10 s opening, first visit only: press -> reel seats (clack) -> lamp strikes -> bloom -> live beam ride to Row F Seat 9 -> FOCALPASS title on the 3D screen -> normal seat view. Skip / Esc / Mute, reduced motion and repeat visits land straight in the seat view, no WebGL -> title over the bloom then the grid.
- Rebuild: `pnpm art:opening` (Blender shots, ~10 min, needs ffmpeg), `pnpm art:audio` (needs art/opening/raw/ sources, see SOUNDS.md; Freesound key in FREESOUND_API_KEY), `pnpm art:title` (Pillow + art/opening/raw/font/).
- Tests: `pnpm exec playwright test opening` (opening, seam, scene hooks), `python art/run_tests.py opening`. Review shots: `SHOT_DIR=<dir> pnpm exec playwright test opening-shots`.
- Final review: Opus + Codex; 8 fixes applied (ledger "Final:" lines). Deferred minors: loading text on Start, audio if the tab hides between press and play, poster crop (Codex: tight and bright).

**Owner feedback 2026-12-04:** sound can be better; the opening is not the way they wanted. They will explain next session: ask first, then redesign.

**Next (was):** owner watches it (`pnpm dev` -> http://localhost:3100, clear localStorage key `focalpass.opening.seen` to replay) and gives notes on pace, sound mix, shot 1 framing, the poster. Also check on a real phone (iPhone Safari autoplay/preload is not testable here). Then the rest of the pitch site below the opening, or phase 2.


## Mini seat map (2026-12-02) - DONE

Plan: `docs/superpowers/plans/2026-12-02-minimap.md`, design `docs/superpowers/specs/2026-12-02-minimap-design.md`.
- Desktop: seat map under the view bar on the 3D view; click a dot to fly to that seat, white dot = your seat, Best views (shared with the grid), "−" hides it.
- Phone: "Open seat map" thumbnail -> full seat grid sheet; picking a seat flies there and closes it.
- Also fixed today: Best views on a block with no top seats jumps to the block that has them; view bar follows the open tab; scores test hook works in dev.

**Next:** pitch-site opening. Owner decided 2026-12-02: **10 s max** (draft's 15 s too long). Proposed beats: 0-2 s reel clicks onto the projector, 2-3 s lamp strikes, 3-8 s beam ride out the port to Row F Seat 9, 8-10 s screen lights + title, site ready. Plus Skip from frame 1, plays only on the first visit, ends in the live seat view. Still open: owner to pick pre-rendered / all live / mix (recommended mix: ~3 s rendered close-ups, seamless switch to the live hall at the beam). Then design doc -> plan.

## Plan 4: fly-in path, seat inspector, seat scores (2026-12-01) - DONE

Plan: `docs/superpowers/plans/2026-11-28-inspector-and-scores.md`. Ledger with every ruling: `.superpowers/sdd/2026-11-28-inspector-and-scores/progress.md` (git-ignored).

- [x] Task 1 fly-in: one shared eased swoop (`src/venue/flyPath.ts`), 1.2-2.5 s, wall clock. Owner chose a fast UI flight over real camera-rig limits (cablecam meant 5-11 s per seat tap). `pnpm export:layout` samples it for desktop and phone.
- [x] Task 2 review hall (`art/kit/vignette.py`) now built from the layout export (19.2 m room, 1.2 m aisles, every module placement); `art/tools/camera_check.py` copied into the repo.
- [x] Task 3 seat inspector: `pnpm inspect` (all seats) or `pnpm inspect -- --seat stalls-F-9 --render` (PNG views). Output in `art/out/inspector/grand-cinema/` (per-seat JSON, summary.json, summary.csv). Runtime about 22 min for 240 seats (6 fly-ins per seat: from the overview and from the section view, at desktop, phone and tall-phone aspects).
  - Found and fixed: fly-ins grazed a ceiling cloud, and walls reappeared right at the lens as section fly-ins entered; every cut-away surface now stays hidden until the camera is 1 m inside the room (CUTAWAY_ZONE in hall.ts).
- Final review (fresh Opus reviewer) fixed: phone fly-ins exported at the real 72svh stage aspect, e2e compares the site camera with the exported path, section fly-ins inspected, swept clearance, scores also go stale when seat geometry changes (layoutHash), overlapping footrests worded plainly. 6 minors deferred (in the ledger).
- [x] Task 4 scores 0-100 (C-value 40, vertical 20, horizontal 20, off-centre 20) in `src/venue/scores/grand-cinema.json`, trusted only while its venueHash matches the venue JSON.
- [x] Task 5 scores on the seat map: view score in every seat label, a star on the best seat(s) per category, a "Best views" chip (top 10% per category), score + plain-words flags in the seat view bar.

**After any venue change:** run `pnpm inspect` and commit `src/venue/scores/grand-cinema.json` (without it the site shows no scores). `python art/inspect_seats.py --scores-only` rescores the last run without Blender.

**Venue fixes from the inspector (owner asked 2026-12-01, done):**
- Recliners: rows 2.0 m apart (was 1.4), platform 1.2 m in front of each recliner, 1.2 m cross-aisle behind row J, back wall at 21.5 m. Footrest walkway now K 0.34 m, L 0.31 m (pass 0.30); no clash.
- Rake grows toward the back: per-row `rise` in the venue JSON (stalls 0.30 -> 0.45 m, recliners at 4.45 m, L +0.92 m), designed so every stalls seat has C >= 90 mm (good) and reclined recliners >= 60 mm. Aisle steps split each rise into even 15-17.8 cm risers.
- Front-row scoring: left as the spec formula; with the rake fixed the stalls score rises front to back (A avg 48, F 70, J 86, recliners 92-95), so row A is clearly last.
- Still flagged by design (owner kept immersive front rows): too close 188, steep 58 (rows A-C), off centre 50.

**Next:** owner looks at it (`pnpm dev` -> http://localhost:3100/cinema, Seats tab -> Best views; open F9). Then decide on the venue fixes above, the pitch-site opening, or phase 2.

## Plan 3: seat view controls, picture, audience (2026-11-28) - DONE

Plan: `docs/superpowers/plans/2026-11-28-seat-view-controls.md`. Ledger: `.superpowers/sdd/2026-11-28-seat-view-controls/progress.md` (git-ignored).

- [x] Task 1 picture formats (Scope 16 x 6.69 m, Flat 12.95 x 7 m), audience switch, accessibility data (wheelchair A1/A22, companions A2/A21, aisle seats)
- [x] Task 2 our own screen picture: `pnpm art:picture` (Blender, ~50 s on the GPU) -> public/pictures/screen.webp (21 KB)
- [x] Task 3 picture on the screen with masking; side curtains slide in for Flat
- [x] Task 4 moviegoers: 80-tri silhouettes in sold seats, never in your own seat
- [x] Task 5 wheelchair spaces (no seat, floor marker), companion and aisle seats in 3D, grid, view bar and legend
- [x] Task 6 seat view dock: Recline (recliners), Lights, Picture, Audience
- [x] Task 7 budgets with audience + Flat: overview 77k tris / 42 calls; K4 140k / 57 desktop, 128k / 50 at 390; look-around max 135k / 56; kit + picture 542 KB. Draw calls are close to the 60 cap: the next feature that adds meshes must merge something.

**Next:** owner looks at it (`pnpm dev` -> http://localhost:3100/cinema, open a seat, try the dock). Plan 4 (fly-in path, Blender seat inspector, seat scores) is written but NOT to be executed until the owner says so.


## Plan 2: engine foundations (2026-11-28, native run) - DONE, waiting for review

Plan: `docs/superpowers/plans/2026-11-27-engine-foundations.md`. Ledger with every ruling: `.superpowers/sdd/2026-11-27-engine-foundations/progress.md` (git-ignored).

- [x] Task 1 schema v2: seat types, Silver/Gold variants, 1.2 m aisles, hall box
- [x] Task 2 hall layout from the venue (port of vignette.py) + `pnpm export:layout` -> art/out/layout/grand-cinema.json
- [x] Task 3 LOD policy (hero = selected + 3 nearest, LOD1 < 13 m) and recliner poses
- [x] Task 4 kit loader (meshopt GLBs + WebP) with a phase-1 fallback when the kit cannot load
- [x] Task 5 kit seats: instanced per tier/LOD/primitive, Gold, status glow (available / selected / sold), recline 1.2 s, picking on any part, sold seats shown dark in 3D and grid
- [x] Task 6 hall: steps, side stairs + landings + rails, stage, frame, panels, coves, clouds, exits; cutaway for overview/section
- [x] Task 7 lighting states pre-show / trailers / film (store `setLighting`), egress lights always on
- [x] Task 8 budgets in the production build. Measured: overview 67k tris / 39 calls; worst seat (K4, computed) 132k / 54 desktop, 122k / 47 at 390x664; kit 520 KB of 2 MB; lost WebGL context falls back to the grid.

Venue changes (spec line 105 allows them): hall width 17.6 -> 19.2 m (wider aisles pushed the rows into the side stairs), recliner rake 0.55 -> 0.51 m (3 x 0.17 m risers).
Test infra: e2e now uses the GPU by default (`E2E_SWIFTSHADER=1` for the old software path).
Not done in plan 2 (plan 3): visitor buttons for recline / lighting / Scope-Flat, picture on the screen, moviegoers, seat inspector + scores, accessibility markings. `art/kit/vignette.py` still has the old aisles/rake (Blender review hall only).

Final review 2026-11-28: fresh Opus reviewer + agy (Codex hit its usage limit until 2026-12-03). Fixed: sold-seat preview keeps its dark glow, look-around budget sweep (max 130k tris / 53 calls), step lights and cross-aisle rail now follow their row arcs. 7 minors deferred (listed in the ledger).

**Next:** owner looks at it (`pnpm dev` -> http://localhost:3100/cinema), then plan 3. Branch `phase1-cinema`, not pushed.


## Plan 1 progress (2026-11-27, native run)

- [x] Task 1 scaffold + test runner (`python art/run_tests.py [filter]`)
- [x] Task 2 standard seat: 2264 tris, 6/6 tests; Codex design review applied (thin glow piping, shoulder taper, tip-up pivot axle instead of pedestal, arm top 0.64)
- [x] Task 3 recliner: 2820 tris, 9/9 tests; Codex review applied (softer arms, shallower channels, rear seams, rounder cushion)
- [x] Task 4 materials: 11 materials, 6/6 tests; Silver/Gold switch; Codex review applied (5 taken, 2 rejected: dark *metallic* bronze breaks PBR, glow-as-dielectric reason was wrong for glTF)
- [x] Task 5 hall modules: 7 modules (40-380 tris each), 6/6 tests; Codex review applied (6 taken: indirect uplight cove, ISO-style lit exit face, step-light hood, broader panel facets, matte speaker, handrail posts at both ends; 2 rejected: masking motion is plan 2's engine job, curtain tris already low)
- Review scene `art/kit/vignette.py` (not exported): two standard rows + recliner row on tiers, panels, coves, speakers, exit, Scope screen with Flat masking, pre-show light. Camera VG_Cam. Use it for Task 8's owner look.
- [x] Task 6 LODs + bakes: standard LOD1 650 / LOD2 140 tris, recliner LOD1 676 / LOD2 136; one 1024 atlas per seat type (BaseColor, Normal, ORM, Glow mask, Gold BaseColor); GPU bake ~40 s per seat; 7/7 tests. Codex review applied: moving recliner parts pulled apart while baking (no closed-pose shadows on surfaces that open), Gold/Silver share roughness so Gold reuses the ORM, 3 cm ray reach, every LOD mesh triangulated (bake = export triangulation). Wear now driven by baked curvature (plan values 0.15 / 0.2) in the texture, not on the hero.
- [x] Task 7 export: public/models/kit/ seat_standard.glb 250 KB, seat_recliner.glb 245 KB, hall_kit.glb 46 KB + 4 WebP (Gold base colour, glow masks) + manifest.json = 613 KB of 2 MB; meshopt + WebP, tangents on seats; round-trip re-import checked; 5/5 tests. Codex: GLBs clean; manifest gained slide vector, LOD distances (0/6/14 m), glow-mask colour space, rotation sign note.
- [x] Task 7b hero detail (owner asked 2026-11-27): found the hero materials were exporting as white, fully metallic, roughness 1 (procedural links dropped by glTF). Now export-safe: factors + 4 seamless 512 px detail tiles (fabric weave, leather grain, carpet normals; book-matched walnut colour) via KHR_texture_transform, hero AO in COLOR_0, wear layer removed from the hero (it lives in the baked LOD textures). New tests read the exported values back out of the GLBs. Sizes: standard 274 KB, recliner 280 KB, hall 54 KB, total ~664 KB.
- Plan 2 note: loader needs MeshoptDecoder; enable vertexColors on hero meshes (COLOR_0 = AO); glow masks are data (NoColorSpace).
- [x] Task 8: `pnpm art:build` (art/build.py -> headless build_all.py) rebuilds the whole kit from an EMPTY scene: QA pass, all budgets met, 679 KB, review sheets in art/review/. 48/48 tests (`python art/run_tests.py`).
  - Found + fixed: headless tests used to build inside Blender's default 2 m startup Cube, so earlier AO bakes were occluded by it; the runner now starts from an empty scene. Bake samples 96.
- Review hall (owner asked for a real theatre, 2026-11-27): vignette.py now builds the real venue, grand-cinema.json (240 seats: A-D Silver, E-J Gold, K-L recliners; curved stadium steps, cross-aisle rail, 16 m curved screen, Flat masking, panels/coves/speakers/exits/step lights) with the same layout maths as src/venue/layout.ts. Cameras: VG_Cam (overview), VG_SeatCam (Row F seat 9 eye, 70 deg FOV). K3, L6, L7 reclined.
  - Note for the pitch / plan 3 scores: Row F is 11 m from a 16 m screen -> the screen fills ~72 deg horizontally (spec flags > 60 deg as too close). Front rows of this venue will score "too close".
- Stairs added (owner asked 2026-11-27): side-aisle flights along both walls floor -> recliner tier (25 x 0.17 m risers, 0.30 m treads), K -> L flights (side + centre), half-steps at every stalls aisle row (0.32 -> 2 x 0.16 m), metal nosing, step lights. Stalls platforms now stop at the row ends (real side aisles). Camera VG_StairCam.
  - New kit module SM_StairRail (owner asked 2026-11-27): raked segment tiled up a flight (1.2 m run per segment at 0.17/0.30 pitch, one post at its lower end standing on a nosing, rail top 0.9 m above the nosing line, LED line); SM_HandRail is the level extension at the top landing. Placed on both side flights in the review hall. Stairs/half-steps themselves are engine geometry in plan 2 (from the venue JSON).
  - Venue note: stalls aisles in grand-cinema.json are one seat spacing (~0.5 m clear) - narrower than real egress aisles (~1.1 m+). Widen in plan 2 if the venue should read as real.
- Lighting switch in the review hall (owner asked 2026-11-27): empty `VG_Lighting`, custom property `lighting` 0 pre-show / 1 trailers / 2 film drives every house light, cove, the screen spill and the screen's brightness via plain-arithmetic drivers (no script auto-run needed); egress lighting (step lights, rail LEDs, exits) stays on in all states. Values in vignette.LIGHT_LEVELS = starting point for plan 2's in-app lighting states (spec item 3).
- Codex hall review (2026-11-27) applied, owner said go: new kit modules SM_ProjectionPort, SM_StageSegment, SM_BaffleSegment, SM_MaskTrack, SM_CeilingCloud, SM_AirGrille, SM_RowMarker (+ M_PortGlass, M_RowSign, M_CloudLight). Stair rail reworked to one piece per tread (SM_StairRail sloped, SM_RailLevel, SM_RailPost) so any flight/landing fits by uniform scale. Review hall: two 12-riser flights with a 1.55 m landing, stage, velour screen frame, mask tracks, back-wall panels + 2 booth ports, 15 ceiling clouds with indirect light, slot diffusers, row plaques on every aisle-end seat; lighting retuned (film keeps a faint glow) and two bugs fixed: screen spill pointed at the screen wall (now at the audience), cloud LEDs ignored the lighting switch.
  - Deferred to plan 2/3 (Codex 1, 2, 3, 7): Row F too close (owner kept option (a) for now: keep the immersive front rows, scores explain them); picture on the screen (spec item 6); aisle widths ~0.5 m in grand-cinema.json (schema change); wheelchair + companion spaces (spec item 9).
- Codex 5-angle review (2026-11-27, owner: "take its feedback from all angles"): visual, code, engine contract, safety, phone performance.
  - Applied: recliner upright eye now 0 fore/aft (spec), reclined 0.30 m back. LOD policy fixed against the spec's 150k venue cap: hero only for the selected seat + 3 neighbours, LOD1 (standard 474 / recliner 500 tris) within 13 m, LOD2 beyond; test_venue_triangle_budget proves the worst viewer (K4) = 148,084 tris incl. a 25k hall allowance. LOD parts merged after baking (standard: Body + row-end ArmEnd; recliner: Base, Back+glow, Footrest, Linkage) = fewer draw calls per instanced tier. Manifest: lodMeshes, lodPolicy, glow-mask UV contract, per-module mount conventions, stair-rail yaw convention, batching note. Hall: SM_ExitDoor (doors under every exit sign), rails on both sides of the side stairs, rail on the centre K-L steps, 26 x 162 mm risers (two flights of 13). Recliner: upholstered outer arm panels (no flat slab sides).
  - Rejected with evidence: "GPU bake fails without a GPU" - bake_maps._set_device falls back to CPU; the reviewer's run failed because its read-only sandbox could not save bake images.
  - Plan 2/3 (engine/inspector/venue): Row F 72 deg (owner kept immersive front rows for now), stalls aisles ~0.5 m (schema needs aisle widths, 1.1 m+), wheelchair + companion spaces, screen picture + Scope/Flat, film-state exposure tuned in the web renderer, per-state egress luminance, C-value + footrest walkway + viewing-angle checks, exit routes in the venue JSON, hall static batching per material + frustum culling, GPU texture memory (~28 MiB decoded; consider KTX2, load only needed variants).
  - Judgment calls left as is: module repetition (real halls are regular), warm house vs cool screen light (it is what real halls look like).
- **Owner approved the kit and review hall on 2026-11-27 ("yup it is good"). Plan 1 is closed.**
- **Plan 2 written 2026-11-27:** `docs/superpowers/plans/2026-11-27-engine-foundations.md` (8 tasks: schema v2 + seat types, hall layout + export:layout, LOD policy + recline poses, kit loader with fallback, kit seats, hall, lighting states, budgets). **Resume here tomorrow:** owner reviews the plan, confirms 1.2 m aisles, picks native vs subagent execution (recommend native), then execute. Plan 3 = visitor controls, screen picture, moviegoers, inspector, scores, accessibility.
- Live Blender file: `Documents/Blender/focalpass-sandbox.blend`, scene FP_Kit (Untitled.blend left as it was)

Decisions (check these):
- Recliner eye is not rigid with the back (EMPTY_Eye follows the spec's eye path; a sitter's head pitches ~17 deg while the back turns 50 deg). Plan said parented to the back.
- Recliner footrest also slides out on a linkage (travel solved at build) to reach 0.5 m; new part `SM_Recliner_Linkage` (moves with the footrest, no rotation). Plan 2's manifest must include it.
- Standard seat `SM_SeatStd_Leg` is now the tip-up pivot axle + hubs, not a centre pedestal.
- Wear is installed but near zero (fabric 0.04, leather 0): the per-vertex curvature guess blotched flat faces. **Task 6 must bake a curvature map and turn wear up via smart_material curvature_map** (plan values wear 0.15 / grime 0.2).
- `materials.py` calls two private helpers of the vendored smart_material (`curvature_attribute`, `_apply_mat`) so wear lands only on fabric/leather; re-check if the vendor copy is updated.
- `pnpm art:build` script is Windows/env-var only; replace with a Python wrapper in Task 8.

## Next session (start here)

1. Owner has not yet picked how to run **plan 1** (`docs/superpowers/plans/2026-11-27-seat-hall-kit-blender.md`). Recommendation given: **native** (build in-session, owner watches in Blender, one reviewer at the end). Ask, then execute.
2. Before Blender work: open Blender 5.3, N panel > **MCP for Blender** > Connect. Re-enable the 12 `blender-*` skills and `film-shot-language` (remove them from `skillOverrides` in ~/.claude/settings.json); turn them off again after.
3. Owner saved their live Blender session as an "untitled" .blend on 2026-11-27 (location unknown; it holds scenes FP_Test and FP_Draft plus their own cube scene). Find it (search for recent *.blend), give it a proper name, and keep it outside the repo; the repo rebuilds everything from scripts anyway.
4. Then plans 2 (engine foundations) and 3 (integration + seat inspector) from the approved spec `docs/superpowers/specs/2026-11-27-seat-hall-kit-design.md`.
5. The pitch-site opening (Nolan-style, reel into projector, ride the beam to Row F Seat 9) waits for the kit; rough timing draft: `art/spike/renders/draft_v10001-0360.mp4` (rebuild: `art/spike/build_draft.py`, untracked). Owner has not given feedback on the draft's pacing yet.

## Done 2026-11-26/27
- Opening concept: Nolan principles (verified quotes in ~/.claude/skills/film-shot-language/references/nolan-principles.md); our own skill `film-shot-language` with `camera_check.py`.
- Blender 5.3 + mcp-for-blender connected; 12 EL4CTEO blender skills installed globally.
- Spec approved: seat kit (standard + recliner open/closed, status glow), premium hall + 3 lighting states, recline toggle, moviegoers, screen picture + Scope/Flat, seat scores, accessibility, seat inspector. Owner: seats premium but not the headline; use PVR/IMAX research for numbers, no trade dress.

---

## Earlier status (2026-11-25)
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

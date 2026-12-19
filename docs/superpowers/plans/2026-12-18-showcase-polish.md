# Showcase polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trim the home tour to three honest seats led by the best one, remove every borrowed figure, and make the best seat (L-6) read clearly.

**Architecture:** The tour is data (`src/showcase/tour.ts`) driving a store (`useTour`), caption cards (`TourCards.tsx`) and a screen picture (`Screen.tsx`). We delete the "facts" beat and its picture/assets, reorder the beats, tune L-6's presentation, then regenerate the no-WebGL stills.

**Tech Stack:** Next 16, React Three Fiber, zustand, vitest, Playwright, Python + Pillow (screen cards).

**Spec:** docs/superpowers/specs/2026-12-18-showcase-polish-design.md

## Global Constraints

- No pricing, form, stats row, "how it was made" text, or any number from another company (existing test "no how-it-was-built, no form" must stay green).
- Camera never leaves the hall; draw calls at every tour beat <= 60 (L-6 was 54).
- Desktop and phone ship together; browser-check 360x640 and 390x664 as well as desktop.
- No hosting, no push, commit locally only per task.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Note: the stats row named in TODO.md no longer exists (showcase v2 left the footer only); nothing to remove there.

## Review Focus

- Fast flick past all cards lands on the last beat only, one flight (existing test, now 4 beats).
- Scroll back up from "Your turn" to the last card re-applies that card's seat and hides controls (flight L-6 <- F-9 now, was none).
- A seat picked on the map at "Your turn" shows the film, not the Your turn card (Opening.tsx uses TOUR[beat].seatId generically; must still hold).
- No-WebGL: every card shows a still whose file exists for its beat id, both aspects.
- Score line shows on all three seats, with flags only where the seat has flags.

---

### Task 1: Tour data and cards: drop "facts", reorder, score on every seat

**Files:**
- Modify: `src/showcase/tour.ts`, `src/showcase/TourCards.tsx`, `src/showcase/useTour.ts` (comment "stops 3-5 share Row L"), `tests/unit/tour.test.ts`
- Delete: `src/showcase/facts.ts`
- Test: `tests/unit/tour.test.ts`

**Interfaces:**
- Produces: `TourBeat.id` is `"best-seat" | "too-close" | "your-seat" | "your-turn"`; `TOUR` has 4 beats in that order.

- [ ] **Step 1: Rewrite the tour unit test first.** In `tests/unit/tour.test.ts` assert: seatIds `["recliners-L-6","stalls-A-11","stalls-F-9","recliners-L-6"]`; recline `[1,0,0,1]`; lighting `["film","preshow","preshow","film"]`; pictures `["film","film","film","yourturn"]`; controls `[false,false,false,true]`; keep `RECLINE_DELAY_MS === 1400`. Delete the "facts" test and its import. In the `tourState` tests keep logic but use 4 cards where the array length matters (last-card expectation becomes beat 3).
- [ ] **Step 2: Run `pnpm test tests/unit/tour.test.ts`**; expected FAIL on the order/length assertions.
- [ ] **Step 3: Edit `tour.ts`:** remove the `"facts"` id and beat; order best-seat, too-close, your-seat, your-turn; your-turn stays on `recliners-L-6`, recline 1, lighting film, picture yourturn, controls true. Update the header comment (best first, then an honest bad seat, then a normal one, then the visitor's turn; Peak-end: the visitor ends on the best seat with the controls).
- [ ] **Step 4: Edit `TourCards.tsx`:** remove the `FACTS` import and every `b.id === "facts"` branch (including the phone-hidden classes and the sources list). Show the `data-testid="tour-score"` line for beats best-seat, too-close and your-seat: `View {score}/100` then ` · {flags}` only if `s.flags.length`; best-seat keeps "best in the house"; colour amber for flagged, gold otherwise. Remove the now-dead `b.picture === "film" ? ... : "items-end pb-6"` compact variant only if no remaining beat needs it (your-turn still does: keep).
- [ ] **Step 5: Delete `src/showcase/facts.ts`;** update the useTour.ts comment to say the best seat and Your turn share Row L but are not adjacent, so the flight back to L-6 comes from the existing not-sameSeat path.
- [ ] **Step 6: Run `pnpm test` and `pnpm exec tsc --noEmit`**; expected: all unit tests pass, no type errors (a `"facts"` reference elsewhere in src is Task 2).
- [ ] **Step 7: Commit** `feat(home): tour is three seats, best first, no borrowed figures`.

### Task 2: Remove the facts screen card and its assets

**Files:**
- Modify: `src/state/view.ts:11` (drop `"facts"` from `ScreenPicture`), `src/scene/Screen.tsx:13,68` (comments), `art/opening/screen_cards.py` (delete `facts()`, update docstring and `main()`), `tests/e2e/screen.spec.ts:80`
- Delete: `public/pictures/facts.webp`
- Test: `tests/e2e/screen.spec.ts`

**Interfaces:**
- Consumes: Task 1 (no beat uses picture "facts").
- Produces: `ScreenPicture = "film" | "title" | "dark" | "scroll" | "yourturn"`.

- [ ] **Step 1: Update the screen e2e test** name and loop to `["scroll","yourturn"]`. Run it; expected: passes already (facts removal does not break it) so the real gate is `tsc` in Step 3.
- [ ] **Step 2: Make the edits above.** Run `python art/opening/screen_cards.py` to confirm scroll and yourturn rebuild identically in size terms (no `facts.webp` written).
- [ ] **Step 3: Run `pnpm exec tsc --noEmit && pnpm lint`**; expected clean.
- [ ] **Step 4: Remove facts e2e tests** in `tests/e2e/showcase-tour.spec.ts`: "stop 4 puts the figures..." (line ~216) and "the facts card says the figures are other products' results" (~286). Renumber the remaining tests' beat/stop expectations for 4 beats: "each card flies to its seat; the last one reclines" (now: card 0 reclines L-6 immediately, last card reclines too), "scrolling back replays the earlier beat" (seat order L-6 then A-11), "a fast flick" (final seat L-6, `seen` list in the wheel test stays `["", "recliners-L-6"]`), "a resize mid-tour" (beats indexes), "scrolling up from stop 5 to stop 4" becomes "from stop 4 to stop 3: hides controls, seat F-9". Each updated test keeps its original intent.
- [ ] **Step 5: Run `pnpm exec playwright test showcase-tour screen showcase-sections --project=desktop --project=phone-390`** (GPU; `E2E_SWIFTSHADER=1` if no GPU). Expected: all pass, 0 failures except the known timing-flaky seam tests.
- [ ] **Step 6: Commit** `chore(home): remove the facts screen card and its tests`.

### Task 3: Make L-6 read clearly

**Files:**
- Modify (builder finds the exact one): lighting values in `src/venue/lighting.ts` / `src/scene/HallLights.tsx` for the tour's "film" state at recliners-L-6 only via a tour-scoped override, or the seat's tour pose in `src/showcase/tour.ts` (add optional `TourBeat.exposure?: number`).
- Test: `tests/e2e/showcase-tour.spec.ts` (new test), `tests/unit/tour.test.ts`

**Interfaces:**
- Consumes: Task 1's `TOUR`.
- Produces: optional `TourBeat.exposure` consumed by the existing hall exposure path (HALL_EV per aspect) so other seats are untouched.

- [ ] **Step 1: Measure first.** Run the stills writer (`STILLS=1 SHOT_DIR=<dir> pnpm exec playwright test showcase-stills --project=desktop --project=phone-390`) and record, for each of the three seats at 16x9 and portrait: mean luma of the whole frame and of the screen region, and the screen's width as a fraction of the frame. Save numbers in the task notes. Do not tune before this.
- [ ] **Step 2: Write the failing test** `best seat is not darker than the flagged seat`: in the e2e, at each of the beats best-seat and too-close wait for `cameraSettled`, read a screenshot's mean luma of the screen area, and assert `lumBest >= 0.85 * lumTooClose` (adjust the 0.85 to what Step 1 shows is fair, then fix it) and that the screen width fraction at best seat is >= the measured honest geometry value (do not widen FOV or move the camera: smaller than row A is physically true). Run it; expected FAIL.
- [ ] **Step 3: Implement `TourBeat.exposure`** (or the lighting tweak Step 1 pointed to) applied only while that beat is active; reset on leaving the tour. If the cause is the reclined eye pose cropping the screen, adjust the recline pitch for the tour only, not the real seat model.
- [ ] **Step 4: Run the new test, `pnpm test`, and the draw-call test "draw calls stay under the cap at every beat"**; expected pass, <= 60 calls.
- [ ] **Step 5: Show the owner the three stills (desktop + 390)** and wait for approval before Task 4. Commit `fix(home): best seat reads clearly in the tour`.

### Task 4: Regenerate stills, full verification, notes

**Files:**
- Modify: `public/showcase/*.webp` (your-seat, too-close, best-seat, each 16x9 + portrait), `TODO.md`
- Test: all suites

**Interfaces:**
- Consumes: Tasks 1-3.

- [ ] **Step 1: Regenerate stills** with the command in Task 3 Step 1, convert PNG to WebP (same quality as existing files), overwrite the six files.
- [ ] **Step 2: Run full verification:** `pnpm test`, `pnpm lint`, `pnpm exec playwright test` (desktop, phone-360, phone-390), `pnpm e2e:prod`. Expected: 0 failures (re-run the known timing-flaky seam tests alone if they fail).
- [ ] **Step 3: Browser check** at 1440, 390x664 and 360x640: the tour top to bottom, Back, Your turn controls, no-WebGL stills.
- [ ] **Step 4: Update `TODO.md`:** showcase polish done, facts/football-club/"1 tier" items closed, real-phone check still owner's, phase 2 next.
- [ ] **Step 5: Commit** `docs: TODO after showcase polish`.

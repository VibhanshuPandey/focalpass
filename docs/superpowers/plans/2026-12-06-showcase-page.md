# Showcase Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Below the home page's opening, add a guided tour of three seats inside the live hall, a "why it matters" section with three sourced numbers, a "your turn" hand-back and the owner's signature.

**Architecture:** The home page (`OpeningHome`) keeps its one `CinemaView` stage; the stage becomes sticky and caption cards scroll over it. A pure module (`src/showcase/tour.ts`) turns card positions into a mode (free / tour) and an active beat; a hook (`useTour`) applies the beat to the existing view store (selectSeat, setRecline, setLighting). Flat sections follow the sticky block. No new libraries.

**Tech Stack:** Next.js App Router, React 19, React Three Fiber, zustand view store, Tailwind, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-showcase-page-design.md` (approved 2026-12-06). Read it first.

## Global Constraints

- No new dependencies (no scroll or animation library); IntersectionObserver / scroll listeners only.
- One canvas: the opening's stage is the tour's stage. Draw calls <= 60 at every beat, desktop 1440x900 and phones 360x640, 390x664.
- The canvas stops drawing (`paused`) once the sticky stage has fully scrolled out of view.
- /cinema behaves exactly as today (all existing e2e specs stay green).
- The canvas never traps page scroll on phones; on the home page one finger scrolls, two fingers look around.
- Reduced motion: beats cut (CameraRig already cuts when prefers-reduced-motion); recline/lighting change instantly.
- Only the three numbers in `src/showcase/facts.ts`, each linked (target _blank, rel noopener noreferrer); the copy says they are other products' results.
- No "how it was built" content, no pricing, no form, no analytics.
- Copy: short, plain, no hype words ("revolutionize", "seamless", "next-gen", "unlock"), no em dashes, no emoji.
- Not generic AI styling: no gradient blobs, no emoji icons, no centered hero with two buttons. Big Shoulders (already loaded in Opening.tsx) for display type.
- Every UI change is checked in the browser at 1440x900, 360x640 and 390x664 before its commit; commit messages and code comments name the UX law behind each UI decision.
- The free camera never leaves the hall: inset box x in [-width/2 + 0.4, width/2 - 0.4], y in [0.3, height - 0.4], z in [1.0, backZ - 0.4] (grand-cinema: width 19.2, height 11, backZ 21.5; the screen is at z ~0). Scripts (the opening's ride) are exempt; they are already inside.
- Commits: author email pandeyvibhanshu007@gmail.com, no AI co-author trailer. Push only when the owner asks.

## Review Focus

1. Scrolling during the opening (gate, film, hold, ride, title): the page must not scroll, so the tour cannot start under the film. Test in Task 2.
2. A fast flick from the top straight past card 3: one fly to L-6 only, never a queue of flights. Test in Task 2.
3. Visitor picks their own seat at the top, then scrolls: the tour takes over (F-9); "Your turn" then gives free control, and the smooth scroll back up through the cards must not replay beats. Tests in Tasks 2 and 3.
4. Phone rotated or window resized mid-tour: the active beat is recomputed from the new card positions, no stale beat. Test in Task 2.
5. Keyboard-only visitor: "Your turn" is reachable by Tab and, after it, focus lands on the stage's controls (the view bar's first control). Test in Task 3.

---

### Task 0: The camera stays inside the theatre

**Files:**
- Create: `src/venue/bounds.ts`
- Modify: `src/venue/camera.ts` (`overviewPose`, `sectionPose`), `src/scene/CameraRig.tsx` (wall colliders, target boundary), `src/scene/VenueScene.tsx` (pass the hall box to CameraRig)
- Test: `tests/unit/bounds.test.ts`, `tests/e2e/inside-hall.spec.ts`

**Interfaces:**
- Produces: `type Box = { min: Vec3; max: Vec3 }`; `function hallInterior(venue: Venue): Box` (the inset box above); `function clampInside(p: Vec3, box: Box): Vec3`; `function insidePose(pose: CameraPose, venue: Venue, aspect: number): CameraPose` (moves the eye along the view ray toward the target until it is inside the box, then widens fov, capped at 85, so the screen's full width still fits at that aspect).
- `overviewPose` and `sectionPose` return `insidePose(...)` of today's fit. CameraRig gets `bounds?: Box`: in free orbit (not seat view, not a script, not a flight) it sets `colliderMeshes` to one invisible box mesh of the hall interior (BackSide, not rendered, `visible=false` but raycastable) and `setBoundary` on the target to the same box.

- [ ] **Step 1: Failing unit tests:** `hallInterior(grand)` equals `{min:[-9.2,0.3,1.0], max:[9.2,10.6,21.1]}`; for every aspect in [0.46, 0.56, 1.0, 1.6, 1.78, 2.2]: `overviewPose` and every `sectionPose` position is inside the box (`clampInside(p) === p`), the screen centre is in front of the camera, and the screen's two edges project inside the frame horizontally.
- [ ] **Step 2: Failing e2e (`inside-hall.spec.ts`, desktop + phone-390):** on /cinema and on / (opening seen): at overview, `mouse.wheel(0, 5000)` 20 times (zoom out) then drag-orbit 600 px left and up: `camera().position` stays inside the box (0.05 m tolerance); same in a section view. Two-finger pinch-out on phone-390 via CDP: still inside.
- [ ] **Step 3: Run both**, expect FAIL (overview is outside today).
- [ ] **Step 4: Implement.** Then `pnpm export:layout` (the fly-in samples start from the new poses) and commit the layout export if tracked.
- [ ] **Step 5: Run `pnpm test`, `pnpm exec playwright test inside-hall flypath cinema minimap scores hall-kit`**, expect PASS. Fix expectations that hard-coded the old outside overview only when the new pose is the reason, and say so in the commit.
- [ ] **Step 6: Browser check** /cinema overview, a section and a seat at 1440x900, 390x664, 360x640 (walls visible, nothing cut away, seats readable); stills to the stills folder.
- [ ] **Step 7: Commit** `feat(camera): the camera stays inside the theatre` (UX: Jakob's law, a real room has walls; Tesler's law, the limit is the room's, not a setting).

### Task 1: Tour beats, tour state and facts (pure)

**Files:**
- Create: `src/showcase/tour.ts`, `src/showcase/facts.ts`
- Test: `tests/unit/tour.test.ts`

**Interfaces:**
- Produces:
  - `type TourBeat = { id: "your-seat" | "too-close" | "best-seat"; seatId: string; recline: 0 | 1; lighting: LightingState; title: string; body: string }`
  - `const TOUR: readonly TourBeat[]` (3 entries, in order)
  - `const RECLINE_DELAY_MS = 1400` (recline starts once the fly-in has landed; useTour uses 0 under prefers-reduced-motion)
  - `type CardRect = { top: number; bottom: number }` (viewport px, from getBoundingClientRect)
  - `function tourState(cards: CardRect[], viewportH: number, armed: boolean): { mode: "free" | "tour"; beat: number | null }`
  - `type Fact = { figure: string; label: string; source: string; quote: string; url: string }`, `const FACTS: readonly Fact[]`

- [ ] **Step 1: Write the failing tests**

```ts
test("three beats in story order on real seats", () => {
  expect(TOUR.map((b) => b.seatId)).toEqual(["stalls-F-9", "stalls-A-11", "recliners-L-6"]);
  expect(TOUR.map((b) => b.recline)).toEqual([0, 0, 1]);
  expect(TOUR.map((b) => b.lighting)).toEqual(["preshow", "preshow", "film"]);
  for (const b of TOUR) expect(layout.seats.some((s) => s.id === b.seatId)).toBe(true);
});
test("tour starts as card 1 enters, a beat fires when its card reaches the middle", () => {
  const vh = 800;
  expect(tourState([{ top: 900, bottom: 1300 }, { top: 1700, bottom: 2100 }, { top: 2500, bottom: 2900 }], vh, true)).toEqual({ mode: "free", beat: null });
  expect(tourState([{ top: 700, bottom: 1100 }, { top: 1500, bottom: 1900 }, { top: 2300, bottom: 2700 }], vh, true)).toEqual({ mode: "tour", beat: null });
  expect(tourState([{ top: 350, bottom: 750 }, { top: 1150, bottom: 1550 }, { top: 1950, bottom: 2350 }], vh, true)).toEqual({ mode: "tour", beat: 0 });
});
test("a fast scroll lands on the last card reached, not a queue", () => {
  expect(tourState([{ top: -2000, bottom: -1600 }, { top: -1200, bottom: -800 }, { top: -400, bottom: 0 }], 800, true)).toEqual({ mode: "tour", beat: 2 });
});
test("after the last card has scrolled away the tour holds its last beat", () => {
  expect(tourState([{ top: -3000, bottom: -2600 }, { top: -2200, bottom: -1800 }, { top: -1400, bottom: -1000 }], 800, true)).toEqual({ mode: "tour", beat: 2 });
});
test("disarmed (Your turn's scroll back up) is always free", () => {
  expect(tourState([{ top: 350, bottom: 750 }, { top: 1150, bottom: 1550 }, { top: 1950, bottom: 2350 }], 800, false)).toEqual({ mode: "free", beat: null });
});
test("facts: three, linked, sourced", () => {
  expect(FACTS.map((f) => f.figure)).toEqual(["+7.6%", "1 tier", "~0"]);
  for (const f of FACTS) expect(f.url).toMatch(/^https:\/\//);
  expect(FACTS[0].url).toBe("https://www.tickx.com/solutions/view-from-seat");
  expect(FACTS[1].url).toBe("https://www.thestage.co.uk/promoted-content/ten-years-and-still-going-strong-how-preevue-became-a-quiet-industry-force");
  expect(FACTS[2].url).toBe("https://3ddigitalvenue.com/es/how-elche-cf-eliminated-season-ticket-refunds-with-3d-seat-visualization/");
});
```

- [ ] **Step 2: Run `pnpm test tour`**, expect FAIL (module not found).

- [ ] **Step 3: Implement `tour.ts` and `facts.ts`.** `tourState`: not armed -> free/null; mode is "tour" when card 0's top < viewportH (entering); beat = highest index whose card top <= viewportH / 2, else null. Exact copy:
  - TOUR[0]: title "Row F, Seat 9", body "This is your view. Before you pay."
  - TOUR[1]: title "Row A, Seat 11", body "Too close. Neck up the whole film. FocalPass tells you before you book." (the card also shows the score and flags from the scores file, Task 2)
  - TOUR[2]: title "Row L, Seat 6", body "The best seat in the house. Lean back."
  - FACTS (figure / label / source / quote): "+7.6%" / "more bookings" / "TickX, View from Seat" / "7.6% Increase in conversion rates"; "1 tier" / "better seats booked" / "Preevue A/B tests, The Stage, May 2026" / "people book a seat that, on average, is one tier better"; "~0" / "refund requests" / "Elche CF with 3D Digital Venue" / "season ticket refund and change requests drop almost to zero".

- [ ] **Step 4: Run `pnpm test tour`**, expect PASS.

- [ ] **Step 5: Commit** `feat(showcase): tour beats, tour state and sourced facts`.

### Task 2: The tour over the live hall (home page)

**Files:**
- Modify: `src/app/cinema/CinemaView.tsx` (new optional props, defaults keep /cinema unchanged)
- Modify: `src/scene/VenueScene.tsx`, `src/scene/CameraRig.tsx` (touch mode)
- Modify: `src/opening/Opening.tsx` (wire the tour; lock scroll until done; pause off-screen; Scroll hint)
- Create: `src/showcase/useTour.ts`, `src/showcase/TourCards.tsx`
- Test: `tests/e2e/showcase-tour.spec.ts`

**Interfaces:**
- Consumes: `TOUR`, `RECLINE_DELAY_MS`, `tourState`, `CardRect` (Task 1); view store `selectSeat`, `setRecline`, `setLighting`, `setPicture`.
- Produces:
  - `CinemaView` props: `stickyStage?: boolean` (stage is `sticky top-0` inside a wrapper that also renders `overlay`), `overlay?: ReactNode` (rendered after the stage inside that wrapper; the tour cards), `after?: ReactNode` (rendered instead of the venue-info section), `touch?: "default" | "scroll"`, `inputOff?: boolean` (stage ignores pointer input).
  - `VenueScene` prop `touch?: "default" | "scroll"`: "scroll" -> `data-touch="scroll"` in every mode and CameraRig gets `touches.one = NONE, touches.two = TOUCH_ROTATE` in seat view.
  - `useTour(store: ViewStore, cards: RefObject<(HTMLElement | null)[]>, enabled: boolean): { mode: "free" | "tour"; beat: number | null; disarm(): void }` (rAF-throttled scroll + resize listener; applies a beat only when `beat` changes; sets `setPicture("film")` and the beat's lighting at once; recline goes to 0 at once and to the beat's value after RECLINE_DELAY_MS (0 under reduced motion), timer cancelled on change; `disarm()` keeps it free until `tourState` returns mode "free" with armed=true again, i.e. the visitor is back at the top).
  - `TourCards({ beats, onRefs, scores })`: three caption cards, each `min-h-svh`, card text block placed in the lower third on desktop and below the seat's sight line on phones; `data-testid="tour-card-<id>"`. Card 2 shows "View 59 · steep · too close" from `scores.seats["stalls-A-11"]`.
  - Home hook additions on `window.__focalpassOpening`: `tour: () => ({ mode, beat })`.

- [ ] **Step 1: Write the failing e2e tests** (`showcase-tour.spec.ts`; every test starts on `/` with `localStorage["focalpass.opening.seen"]="1"` so the opening is skipped, except test 1):
  1. `the page cannot scroll during the opening`: first visit, press Start, `mouse.wheel(0, 2000)`, `window.scrollY` stays 0 while phase != "done"; after Skip, scrolling works.
  2. `each card flies to its seat`: scroll card i's top to 40% of the viewport, `expect.poll(view().seatId)` -> TOUR[i].seatId; after card 3 and 2 s, `backDeg("recliners-L-6")` > 30 and `lighting().state` = "film".
  3. `tour hides the controls, the top gives them back`: at card 1 `getByTestId("minimap")` hidden (desktop) and the canvas wrapper has `pointer-events: none`; scroll to 0 -> minimap visible.
  4. `scrolling back replays the earlier beat`: from card 3 back to card 2 -> seatId stalls-A-11, recline 0, lighting preshow.
  5. `a fast flick goes straight to the last card`: `window.scrollTo(0, card3Top)` in one call; `fly().startMs` changes exactly once within 500 ms and seatId = recliners-L-6.
  6. `own seat at the top, then the tour takes over`: selectSeat("stalls-C-10") at the top, scroll to card 1 -> stalls-F-9.
  7. `resize mid-tour recomputes the beat`: at card 2, `setViewportSize` 1440x900 -> 900x1440; tour().beat equals the beat whose card top is above the new middle.
  8. `draw calls stay under the cap and the stage pauses off-screen`: at each beat `renderInfo().calls` <= 60; scroll the sticky block out of view, `frame()` does not advance over 500 ms.
  9. phone-390 only, `one finger scrolls the page from the stage`: on the stage, a CDP one-finger swipe up (reuse cinema-phone.spec.ts's pattern) changes `window.scrollY`; the canvas wrapper has `data-touch="scroll"` in seat view.

- [ ] **Step 2: Run `pnpm exec playwright test showcase-tour`**, expect FAIL.

- [ ] **Step 3: Implement.** CinemaView: wrap the stage section in `<div className="relative">` when `stickyStage`; the overlay sits after the stage with `-mt-[100svh]` and `relative z-10 pointer-events-none` (cards re-enable pointer events on their own text block). Opening.tsx: `html.style.overflow = "hidden"` while phase is not "done" (restore in cleanup); pass `stickyStage`, `touch="scroll"`, `overlay={<TourCards/>}`, `uiHidden={phase !== "done" || tour.mode === "tour"}`, `inputOff={tour.mode === "tour"}`, `paused={paused || stageOffscreen}` (IntersectionObserver on the sticky wrapper, threshold 0); a "Scroll" hint (Big Shoulders, small, bottom centre, fades out on the first scroll) appears when phase becomes "done".

- [ ] **Step 4: Run `pnpm exec playwright test showcase-tour cinema opening`**, expect all PASS (cinema + opening prove /cinema and the opening are unchanged).

- [ ] **Step 5: Check in the browser** at 1440x900, 390x664, 360x640: cards readable over the hall, no card covers the screen on phones. Save screenshots to `.superpowers/sdd/2026-12-06-showcase/stills/`.

- [ ] **Step 6: Commit** `feat(showcase): guided tour of three seats over the live hall` (body names the UX laws: Serial position for the 3-beat story, Von Restorff for the bad seat's flags, Doherty threshold for one fly per card).

### Task 3: Why it matters, Your turn, signature

**Files:**
- Create: `src/showcase/Sections.tsx` (`WhyItMatters`, `YourTurn`, `Signature`)
- Modify: `src/opening/Opening.tsx` (pass `after={<Sections …/>}`)
- Test: `tests/e2e/showcase-sections.spec.ts`

**Interfaces:**
- Consumes: `FACTS` (Task 1), `useTour().disarm` (Task 2).
- Produces: `YourTurn({ onTurn }: { onTurn(): void })`; `onTurn` = `disarm()`, `window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })`, then focus the view bar's first button once `scrollY === 0`.

- [ ] **Step 1: Write the failing tests:**
  1. `three facts, each linked to its source`: three `[data-testid=fact]`, link hrefs equal FACTS urls in order, each `target=_blank` and `rel` contains noopener; the section text contains "other view-from-seat products".
  2. `one line on what FocalPass adds`: text contains "Every seat scored" and "phone".
  3. `Your turn hands the hall back without replaying beats`: from the sections, click "Your turn"; record `fly().startMs` before; at scrollY 0: tour().mode = "free", seatId = "recliners-L-6", `fly().startMs` unchanged, minimap visible.
  4. `keyboard: Your turn is reachable and focus lands on the stage controls`: Tab to it, Enter, `document.activeElement` is inside the view bar.
  5. `signature`: link "vibhanshupandey.com" with href `https://vibhanshupandey.com`; text "Built by Vibhanshu Pandey".
  6. `no how-it-was-built, no form`: page has no `form`, no text "Blender", "inspector", "built with".

- [ ] **Step 2: Run `pnpm exec playwright test showcase-sections`**, expect FAIL.
- [ ] **Step 3: Implement `Sections.tsx`** (Proximity: figure, label and source together; Prägnanz: three equal blocks; Fitts: Your turn >= 44 px tall, full width on phones). Lead line above the figures: "What other view-from-seat products have measured". Line under them: "FocalPass adds a score for every seat, works on your phone, and shows recliners and wheelchair spaces." Your turn copy: heading "Your turn", button "Pick any seat", link "Open the full cinema" to /cinema.
- [ ] **Step 4: Run `pnpm exec playwright test showcase`**, expect PASS.
- [ ] **Step 5: Browser check at the three sizes, screenshots to the stills folder.**
- [ ] **Step 6: Commit** `feat(showcase): why it matters, your turn, signature`.

### Task 4: No-WebGL stills

**Files:**
- Create: `tests/e2e/showcase-stills.spec.ts` (writer, runs only with `STILLS=1`), `public/showcase/{your-seat,too-close,best-seat}-{16x9,portrait}.webp`
- Modify: `src/showcase/TourCards.tsx` (show the still behind each card when `webgl` is false)
- Test: `tests/e2e/showcase-sections.spec.ts` (add one test)

**Interfaces:**
- Consumes: `TOUR` ids; `CinemaView`'s existing `onFallback` (OpeningHome already stores `webgl=false`; expose it as state to TourCards).

- [ ] **Step 1: Write the failing test** `no WebGL: each card shows its seat still`: launch with WebGL disabled the way `opening.spec.ts`'s no-WebGL test does; three `img[data-testid=tour-still]` with `naturalWidth > 0`, srcs ending in the beat ids.
- [ ] **Step 2: Run it**, expect FAIL.
- [ ] **Step 3: Write the stills** with `STILLS=1 pnpm exec playwright test showcase-stills --project=desktop --project=phone-390` (each beat's seat view, controls hidden, screen picture "film", PNG -> WebP q80 via ffmpeg, each <= 120 KB), then render them in TourCards when `!webgl` (`object-cover`, `alt` = the card title).
- [ ] **Step 4: Run `pnpm exec playwright test showcase`**, expect PASS.
- [ ] **Step 5: Commit** `feat(showcase): seat stills when 3D is unavailable`.

### Task 5: Design pass and full verification

**Files:** `src/showcase/*`, `src/opening/Opening.tsx` (styling only), `tests/prod/perf.spec.ts` (add the beats), `TODO.md`.

- [ ] **Step 1:** Load the `impeccable` skill and run its critique on the page at 1440x900 and 390x664 against the spec's anti-goals; apply only fixes that do not change behaviour; record each ruling with its UX law in `.superpowers/sdd/2026-12-06-showcase/progress.md`.
- [ ] **Step 2:** Add to `tests/prod/perf.spec.ts`: at each of the three beats on desktop and phone-390, `calls <= 60` and `triangles <= 150000`.
- [ ] **Step 3:** Run everything: `pnpm test`, `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm exec playwright test`, `pnpm e2e:prod`. Expected: all pass (16 opening skips are by design).
- [ ] **Step 4:** Update `TODO.md` (what was built, how to view it, open items) and commit `chore(showcase): design pass, budgets, TODO`.

# Pitch-site opening: design

Date: 2026-12-03. Status: owner picks in (2026-12-03), waiting for doc approval.
Builds on: `2026-11-25-focalpass-design.md`, `2026-11-27-seat-hall-kit-design.md` (kit, review hall), plan 4 (fly-in path, `src/venue/flyPath.ts`). Concept from 2026-11-26/27 (Nolan principles, `~/.claude/skills/film-shot-language`). Rough timing draft: `art/spike/build_draft.py` (15 s, too long).

## Intent

FocalPass is a fun, learning, stand-out project (owner, 2026-11-26): the first ten seconds should make someone say "how did you make this". The opening is a short film that turns into the product: a reel goes onto a projector, the lamp strikes, the camera rides the projector beam out into the hall and lands in Row F Seat 9, and the screen lights up with the title. The point it makes without words: FocalPass shows you the view from your seat. The seat view is the signature; seats and projector are supporting cast.

## Owner decisions (2026-12-02 / 2026-12-03)

- **10 s max** from the moment the film starts.
- **Mix (approach C):** about 3 s of Blender-rendered close-ups, then a seamless switch to the live 3D hall for the beam ride and landing.
- **Sound:** a button press, then the reel running, with a subtle soothing string (violin/cello) under it; the rest of the sound design is the builder's call within that.
- Skip from frame 1; plays only on the first visit; ends in the live seat view.
- Standing rules: no hosting until every phase is done; push only when asked; free/open sources only, licence checked.

## Approaches considered

| | How | Trade-off |
|---|---|---|
| A. Pre-rendered | whole 10 s as a Blender video | best close-ups; heavy file; ends on a video frame, not the live hall, so the hand-off is a visible cut |
| B. All live | three.js for everything | light, seamless; reel/projector close-ups look like a game asset next to real-sounding audio |
| **C. Mix (chosen)** | ~3 s rendered close-ups, live from the beam on | real-looking close-ups where the eye is closest, real product at the end; needs a matched seam |

## The sequence

The visitor's press starts the film. Browsers block sound until a user gesture, so the press is both the first beat and what unlocks audio.

| Time | Picture | Sound |
|---|---|---|
| before | Near-black frame, one control: the projector's power switch (label e.g. "Start the show"), plus Skip. Nothing else competes for the eye (Hick's, Von Restorff) | silence |
| 0 s | press = the feed reel locks onto the projector spindle (owner, 2026-12-03) | heavy mechanical clack of the reel seating |
| 0-2 s | **rendered:** the reel slides on and seats, then starts turning, film running through the gate | reel motor spin-up into the steady tick of film through the projector |
| 2-3 s | **rendered:** short silence, lamp strikes; light floods the lens and blooms to near-white | ~0.3 s of near silence, then a low thump and electric hum |
| ~3 s | **seam** at the brightest point of the bloom: video fades out over the live scene, which starts at the same camera pose and also blooms, then settles | hum continues across the seam |
| 3-8 s | **live:** camera rides the beam out of the booth port, over the rows, lands at Row F Seat 9 eye height | projector noise falls away into hall room tone; one sustained warm string note rises slowly (not a melody) |
| 8-10 s | **live:** screen lights from dark with the FocalPass title as the picture; house lights at pre-show | note settles into a quiet chord and fades; room tone remains |
| 10 s | site is ready: visitor is in the live seat view at F9 with the normal seat-view UI (view bar, dock, mini map) fading in | silence / room tone |

Shot language follows `film-shot-language`: object before place, real camera physics in the rendered part (slider/dolly), cable-cam style ride after the seam. The ride may be faster than a real rig (owner chose fast UI flights on 2026-12-01).

## Rendered part (Blender)

- The pre-press frame is a rendered still of the projector in the dark booth, with an accessible web button laid over it (builder's call: a rendered switch nobody sees moving is wasted work).

- New hero assets: a 35 mm film projector with feed reel, film path, lens and lamp house, and the power switch. Generic design, no brand trade dress (no Christie/Barco/Kinoton look-alike). Built by script in `art/` like the kit, rebuildable from an empty scene, tests in `art/run_tests.py`.
- The booth and the port are the same geometry as the live hall's back wall/port (SM_ProjectionPort from the kit, positions from the layout export), so the last rendered frame and the first live frame show the same place.
- Output: desktop 16:9 and phone portrait versions (phone framing re-composed, not cropped), ~3 s, plus a poster frame. Codec/size left to the builder; target small enough to start within a second on a normal connection.

## Live part (three.js)

- Same scene as `/cinema` (`VenueScene`, kit, hall, lighting states), loaded behind the video during the press screen and the first 3 s.
- New camera path: port -> Row F Seat 9 eye, ending exactly on the existing seat-view pose for `stalls-F-9`, so the hand-off to normal seat view has no jump.
- Screen picture during the opening: a title card (FocalPass wordmark + one line) instead of `/pictures/screen.webp`; after the opening the normal picture returns.
- Lighting: dark booth -> trailers-level hall during the ride -> pre-show when the screen lights. Uses the existing lighting states.

## Sound

- Built as a few short layers (switch/reel, lamp + hum loop, string note + room tone) scheduled on one Web Audio clock from the press, so the hum can loop through a loading hold and the string note starts only when the ride starts (builder's call after the builder check).
- Sources: CC0 or similarly free licences only (Freesound CC0, Pixabay audio). Every file's URL and licence recorded in the repo. No model-generated music claims without a licence.
- Level: quieter than broadcast loudness; web page politeness matters more than -14 LUFS. Builder picks.
- Mute toggle visible during the film. No sound after the film or on later visits (builder's call: an ambient loop would need its own system and a second tap).

## Rules

- Skip: visible from frame 1, keyboard reachable, Esc also skips. Skip jumps straight to the end state (live F9 seat view, normal picture), sound fades in 0.3 s.
- First visit only (stored in localStorage). Later visits land directly in the end state.
- `prefers-reduced-motion`: no film; straight to the end state, silent.
- The live scene starts loading as the page opens, before the press. Never wait on it forever: if it is not ready at the seam, hold the bloom (hum looping) up to ~1.5 s, then go on; only on a slow device can the film run past 10 s; if WebGL is missing or the scene fails, finish on the title over the bloom and land on the existing grid fallback.
- Phone and desktop ship together; checked at 360x640, 390x664 and desktop.

## Goals

1. Ten seconds that feel like a film, not a loading screen.
2. No visible seam between rendered and live.
3. The visitor ends inside the real product, ready to use it.

## Non-goals

- The rest of the pitch site (sections, venues page, pricing, demo request): its own design next.
- Other venues (phase 2).

## Anti-goals

- Generic "AI site" look: stock fonts, gradient blobs, a spinning logo.
- Blocking the visitor: no forced wait, no sound before a press, no replay on every visit.
- A noticeable cut, colour jump or frame stutter at the seam.
- Breaking performance budgets of the live scene (60 FPS target on a mid-range phone, <= 60 draw calls).

## Where it lives

The opening plays on the home page (`/`), replacing the placeholder. **Full screen on phones and desktop, for the film and the landing** (owner, 2026-12-03): the phone video is a full-screen portrait frame and the F9 landing is framed full screen. The view only gives up height when the visitor scrolls on to the pitch content, never as part of the film. Its end state is the live hall at F9; the full seat-view experience is the same as `/cinema`. The pitch content that comes after it is designed separately.

## Left to the builder

Exact projector design, render engine and samples, video codecs and sizes, the exact easing of the ride, title card typography (must not be a stock AI-site font), sound picks within the brief, component structure, how tests drive the timeline.

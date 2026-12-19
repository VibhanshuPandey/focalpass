# Opening v3: one unbroken shot, led by the light

Date: 2026-12-04. Status: waiting for owner approval.
Changes 2.0-4.0 s of the opening (`2026-12-04-opening-reel-design.md` and `2026-12-03-opening-design.md`). The reel shot (0-2 s), the title and seat landing (8-10 s), Skip/Esc/Mute, first visit only, reduced motion and fallbacks stay.

## Why

Owner watched v2 (2026-12-04): after the projector reveal it needs "a proper transition, like light going, a proper cinematic transition like Christopher Nolan". Today it hard-cuts to black, strikes, washes to white and the live hall appears out of the white: a fade, not a transition.

## Approaches

- **A. One unbroken shot led by the light (chosen; owner: "pick the version that will look best").** No cut: the light itself carries the camera from the booth into the hall.
- B. A match cut on the lens's bright circle to the light pouring through the port, seen from the hall. Simpler, but one cut and less of a "how did they do that".

## Design

| Time | Picture | Sound |
|---|---|---|
| 0-2.0 s | unchanged: whole reel, it spins up, the camera pulls back to the 3/4 view of the projector, now **not coming to rest**, still drifting | switch click, reel motor |
| 2.0 s | the booth work light clicks off; the booth goes near-dark, lit only by faint spill through the port | a light-switch click, then true silence (Nolan's half-second) with only the reel's tick |
| 2.5 s | the lamp strikes inside the projector: light leaks first from the lamphouse seams and vents, flickers, then the lens glows | lamp strike, hum rises |
| 2.6-3.6 s | the camera keeps moving round to the front of the projector as the beam forms in the booth haze and reaches the port; the camera follows alongside the beam (beside it, never staring at the wall) | hum, projector running |
| 3.6-4.0 s | the camera goes through the port with the beam; the dark port edges sweep across the frame and the hall opens up | hum falls away into the hall's room tone |
| 4.0 s | **seam:** live 3D hall takes over at the exact same pose (opening.portPose), hidden inside the port-edge wipe with a short crossfade (about 0.25 s); no white wash | string note starts |
| 4.0-8.0 s | live ride to Row F Seat 9 (now 4 s instead of 5) | as now |
| 8.0-10.0 s | title on the screen, land in the seat view: unchanged | as now |

**Frame shape (Nolan / IMAX):** the film plays letterboxed (2.39:1 on desktop) through the booth; the black bars open to full screen as the camera passes through the port (about 0.6 s). Phones use a taller window that also opens to full screen (builder's call on its shape). The bars are part of the page, so they work over both the video and the live scene.

**Fallback:** if the live scene is not ready at 4.0 s, fall back to the old behaviour: bloom to white and hold with the hum looping (up to 1.5 s), then go on. No WebGL: title over the bloom, then the grid (unchanged).

## Goals / anti-goals

- The light is the transition: someone watching can follow it from the lamp, out of the lens, through the port, into the hall.
- No cut and no fade-to-white in the normal path; the seam is invisible.
- Still 10 s in total.
- Anti-goals: staring at the booth wall, a visible jump or colour/brightness pop at the seam, a beam that looks like a CG cone (it should be a shaft in dusty air), the bars feeling like a loading state.

## Left to the builder

Exact camera path and timing within the beats above, lamphouse leak design, haze density, the crossfade length, phone letterbox shape, how the rendered hall view through the port is matched to the live first frame (lighting/exposure), sound picks for the switch click (sound redesign is still next).

# Opening sound redesign (2026-12-06)

## Why
Owner watched the opening (v3) and said the sound "can be better". On 12-03 they asked for "a button pressed, then the reel scrolling, with a subtle soothing violin in the background". Owner picked music option C on 2026-12-05: a soothing violin lead over a subtle rising swell, calm but building to the title.

## Goals
- Sound follows the picture beat by beat (timeline.ts BEATS: lightsOff 2.0, strike 2.5, portIn 3.3, seam 4.0, titleOn 8.0, end 10.0).
- Music during the ride: real violin phrase (lead) + string swell underneath that peaks at the title (8.0) and resolves on a warm chord with a soft low hit.
- Feels premium and cinematic (Nolan-style silence before impact).

## Non-goals
- No new picture work. No change to Skip / Esc / Mute / reduced motion / first-visit behaviour.

## Anti-goals (fail even if it works)
- Horror or tense "scary strings" mood; cheesy stock-music feel; loud (stay at TARGET_LUFS -22, peak -1.5 dBFS); synthetic sampled-violin sound.

## Beats
| Time | Picture | Sound |
|---|---|---|
| 0 s | press, reel spins | projector switch click + motor spin-up with film rattle speeding up (existing reel layer, may extend) |
| 2.0 s | booth lights off | click, then near-silence: reel ducks hard for ~0.4 s |
| 2.5 s | lamp strikes | thunk (existing strike) + new low boom, hum swells in |
| 3.3-4.0 s | through the port | new soft air whoosh; hum low-passed (muffled) as the booth falls behind |
| 4-8 s | ride to the seat | violin phrase + rising string swell; faint projector rattle far behind; room tone |
| 8-10 s | title | swell resolves on a warm chord + soft low hit, fade out by 10 s |

## Approaches
1. **Edit real CC0 recordings (picked; owner: "do your pick").** Violin phrase + swell from Freesound, trimmed, key-matched, swell peak aligned to 8.0. Natural sound; reuses build_audio.py. Cost: the phrase is someone else's, so its ending is edited to land on 8.0.
2. Compose our own melody, render with a sampled violin: perfect timing, but solo sampled violin tends to sound fake (an anti-goal).
3. Own swell/chord + real violin on top: most control, most work, key/feel matching risk.

## Decided
- CC0 only, read from the Freesound API license field; listed in SOUNDS.md and CREDITS.md (key in FREESOUND_API_KEY).
- **Audition first:** build 3-4 full 10 s preview mixes, each with a different violin phrase (candidates found: szegvari 518568 "Violin Solo Little Sad Story", szegvari 575619 "Summer - Violin Clean", MirMaximus 865575/865576). Owner listens and picks one; then finish that one.
- Pipeline stays: art/opening/build_audio.py -> public/opening/audio/*.{m4a,ogg}; src/opening/audio.ts SCHEDULE mirrors it; ride layers keep following holdUntil() when the live scene is late.

## Left to the builder
- Exact swell source (avoid "scary"-tagged crescendos unless they read warm once pitched/filtered), boom and whoosh choices, layer gains, how the duck and the muffle are done (baked into files vs Web Audio filter), file count/size (keep the total close to today's).

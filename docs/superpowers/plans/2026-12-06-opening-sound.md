# Opening Sound Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the opening's sound with the beat-by-beat design (silence before the strike, boom, port whoosh, muffled hum, violin + rising swell resolving at the title), with the violin chosen by the owner from 3-4 audition mixes.

**Architecture:** Same two halves as today. Host Python + ffmpeg (`art/opening/build_audio.py`) cuts CC0 sources into short layer files and a 10 s preview mix; `src/opening/audio.ts` schedules the layers on one Web Audio clock. The cello `note` layer becomes one pre-mixed `music` layer (violin + swell + resolve chord + low hit, 6 s from the seam), so the existing hold / holdUntil logic carries over unchanged.

**Tech Stack:** Python 3 + ffmpeg, Freesound API v2 (token in env FREESOUND_API_KEY), TypeScript Web Audio, vitest, Playwright, art/run_tests.py.

**Spec:** docs/superpowers/specs/2026-12-06-opening-sound-design.md

## Global Constraints

- CC0 only, checked against the Freesound API `license` field (must contain "publicdomain/zero"); every source in SOUNDS.md and CREDITS.md.
- TARGET_LUFS -22.0 (+-1.0) for the 10 s mix; PEAK_MAX -1.5 dBFS per layer and mix (tests allow <= -1.0 after AAC).
- Beats from src/opening/timeline.ts BEATS: lightsOff 2.0, strike 2.5, portIn 3.3, seam 4.0, titleOn 8.0, end 10.0. Audio schedules must read/mirror these, not new numbers.
- Mood: warm, calm, building. Not horror/tense, not cheesy, no synthetic-sounding violin.
- Total audio payload (all .m4a) <= 1.5x today's total (measure today's first).
- No change to Skip / Esc / Mute / reduced-motion / first-visit behaviour.
- Commits: conventional messages, NO Co-Authored-By or any Claude attribution. Do not push.
- Ledger: .superpowers/sdd/2026-12-06-opening-sound/progress.md, same style as earlier ledgers.

## Review Focus

1. Late live scene (seam hold): music starts at the real ride start, never during the hold; the hum stays full in level and stays muffled at the seam setting (no jump back to bright). Test in Task 4.
2. Mute pressed before the press / during the silence beat: no sound leaks from the new whoosh or music layers (they go through master). Test in Task 4.
3. Skip during the swell: fadeOut covers the music layer (it is on master). Covered by the existing fadeOut test once music is in LAYERS; assert music is in LAYERS.
4. Browser where a new file fails to load: loadOpeningAudio throws and the opening runs silent as today (no crash). Existing behaviour; the e2e opening suite must stay green.
5. Silence beat really is quiet: mix RMS over 2.05-2.45 s at least 20 dB under the RMS over 0.3-1.8 s. Test in Task 2.

---

### Task 1: Fetch and license-check the sources

**Files:**
- Create: `art/opening/fetch_sounds.py`
- Modify: `art/opening/SOUNDS.md`, `art/opening/CREDITS.md`
- Test: `art/tests/test_opening_audio.py`

**Interfaces:**
- Produces: `SOURCES: dict[str, list[int]]` in fetch_sounds.py, keys `violin`, `swell`, `boom`, `whoosh`; files land in `art/opening/raw/<key>/<id>.ogg` (HQ preview). Existing raw/ layers (reel, strike, hum) stay.

- [ ] Step 1: Measure and log today's total .m4a size in public/opening/audio (the payload baseline).
- [ ] Step 2: Write test `test_new_sources_are_cc0_and_credited`: for every id in fetch_sounds.SOURCES, the id appears in CREDITS.md and SOUNDS.md, and SOUNDS.md lists it with "CC0".
- [ ] Step 3: Run `python art/run_tests.py opening_audio` -> FAIL (module missing).
- [ ] Step 4: Implement fetch_sounds.py: for each id call `https://freesound.org/apiv2/sounds/<id>/?token=...`, assert license is CC0 (skip + print otherwise), download `previews["preview-hq-ogg"]`. Starting candidates: violin 518568, 575619, 865575, 865576 (listen-check each; replace any that is not a clean solo violin or not warm); swell: search warm string crescendo/swell candidates (MathewHenry 684799/684801 are tagged "scary": use only if pitched/filtered they read warm, else find others); boom: e.g. Khoon 150550 family; whoosh: e.g. Alex_hears_things 521043. Record pick reasons in the ledger.
- [ ] Step 5: Update SOUNDS.md + CREDITS.md; mark cello 48025 "not used since 2026-12-06".
- [ ] Step 6: Run the test -> PASS. Commit `feat(art): opening sound v2 sources (CC0, license-checked)`.

### Task 2: Build the new layers and the audition mixes

**Files:**
- Modify: `art/opening/build_audio.py`
- Test: `art/tests/test_opening_audio.py`

**Interfaces:**
- Consumes: raw/ from Task 1.
- Produces: `LAYERS = ["reel", "lightsoff", "strike", "hum", "whoosh", "music", "room"]`; `SCHEDULE = {"reel": 0.0, "lightsoff": 2.0, "strike": 2.5, "hum": 2.5, "whoosh": 3.3, "music": 4.0, "room": 4.0}`; `VIOLINS: dict[str, dict]` (id -> trim start, semitone shift, gain); CLI `python art/opening/build_audio.py [--violin <id>] [--audition]`; default violin = `DEFAULT_VIOLIN` constant. `--audition` writes `art/out/opening/audition/mix-<id>.wav` for every VIOLINS entry, each loudness-normalised the same way as the real build.

Layer content:
- reel: as today, but ducked to near-silent by 2.05 s (silence beat 2.0-2.5).
- strike: today's thunk + the boom layered under it (one file, <= 3.0 s, boom tail fading).
- whoosh: soft air pass, <= 1.2 s, peak around 0.5 s after its start (camera in the port at ~3.5-3.8 s).
- music: exactly 6.0 s (seam 4.0 -> end 10.0): violin phrase from t=0 (fade in <= 0.5 s), swell under it rising to its loudest at t=4.0 (titleOn), resolve chord + soft low hit at t=4.0, all faded out by 6.0. Swell/chord pitched to the violin's key (semitone shift per VIOLINS entry, set by ear + pitch check, logged).
- hum, lightsoff, room: as today.

- [ ] Step 1: Update tests: durations (strike <= 3.0, whoosh <= 1.2, 5.9 <= music <= 6.1; drop note), `test_music_builds_to_the_title` (RMS of music 3.6-4.4 s > 1.5x RMS of 0.0-1.0 s; RMS 5.8-6.0 s < 0.1x the 3.6-4.4 s RMS), `test_silence_beat` (Review Focus 5 on the preview mix), `test_audition_mixes_exist` (one file per VIOLINS entry, each 10 s, LUFS within 1.0 of target), schedule mirrors audio.ts (parse SCHEDULE from src/opening/audio.ts text and compare).
- [ ] Step 2: Run `python art/run_tests.py opening_audio` -> FAIL.
- [ ] Step 3: Implement. Keep cut(), loop_seamless(), mix_preview() patterns; mix_preview must apply the same hum muffle as the site (lowpass ramp from ~8 kHz at portIn to ~600 Hz at seam) so the preview = what the visitor hears.
- [ ] Step 4: Run `python art/run_tests.py opening_audio` -> PASS; `pnpm art:audio -- --audition` produces the mixes; check payload constraint.
- [ ] Step 5: Commit `feat(art): opening sound v2 layers + violin audition mixes`.

### Task 3: Owner audition (CHECKPOINT - stop here)

- [ ] Step 1: Report the audition file paths (absolute) and one line per mix (what the violin does). Do not continue to Task 4 until the owner picks; the Opus reviewer relays the pick.
- [ ] Step 2 (after the pick): set DEFAULT_VIOLIN, rebuild `pnpm art:audio`, rerun opening_audio tests, commit `feat(art): opening violin <id> picked by owner`.

### Task 4: Site schedules the new layers

**Files:**
- Modify: `src/opening/audio.ts`
- Test: `tests/unit/openingAudio.test.ts`

**Interfaces:**
- Consumes: layer files from Task 2/3; BEATS from src/opening/timeline.ts.
- Produces: `LAYERS = ["reel","lightsoff","strike","hum","whoosh","music","room"]`; `SCHEDULE` built from BEATS (`whoosh: BEATS.portIn`, `music: BEATS.seam`, `room: BEATS.seam`, lightsoff/strike/hum from BEATS); ride = { music, room }; hum routed hum -> BiquadFilter (lowpass) -> humGain -> master, frequency ramps 8000 -> 600 Hz from portIn to seam (exponential).

- [ ] Step 1: Tests (fake ctx gains a createBiquadFilter stub recording frequency automation): `schedule follows the beats` (new object above, equal to BEATS values), `hum is muffled from the port to the seam` (exponentialRampToValueAtTime(600, at+4.0) after setValueAtTime(8000, at+3.3)), `holdUntil moves music and room` (rename of today's note test), Review Focus 1: `hold keeps the hum muffled at the seam level` (no frequency reset above 600 after hold), Review Focus 2: `muted master covers whoosh and music` (both connect to master or a node downstream of it), Review Focus 3: `LAYERS includes music and whoosh, not note`.
- [ ] Step 2: `pnpm test -- openingAudio` -> FAIL.
- [ ] Step 3: Implement in audio.ts.
- [ ] Step 4: `pnpm test` -> all pass; `pnpm exec playwright test opening` -> all pass (rerun only the failing spec once if a seam test flakes under load; log it).
- [ ] Step 5: Commit `feat(opening): sound v2 schedule - whoosh at the port, muffled hum, music from the seam`.

### Task 5: Wrap-up

- [ ] Step 1: `python art/run_tests.py` (opening filter is enough unless build_audio touched shared code), `pnpm test`, `pnpm exec playwright test opening`: quote result lines in the ledger.
- [ ] Step 2: Copy the final art/out/opening/mix-preview.wav to the ledger folder as final-mix.wav for review.
- [ ] Step 3: Update TODO.md (sound v2 done, how to rebuild, open items) and commit `docs: todo - opening sound v2`.

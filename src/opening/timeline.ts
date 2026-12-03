/**
 * The opening's beats, in seconds after the visitor's press (spec: docs/superpowers/specs/2026-12-03-opening-design.md).
 * "Story time" excludes the seam hold: while the live scene is still loading at the seam, the story
 * clock stops (the bloom holds and the hum loops) for at most HOLD_MAX seconds.
 */
export const BEATS = { reelSeated: 0.35, reelRun: 2.0, strike: 2.3, seam: 3.0, rideEnd: 8.0, titleOn: 8.0, end: 10.0 } as const;
export const HOLD_MAX = 1.5;
/** The rendered close-ups end at the bloom peak, which is the seam. */
export const VIDEO_SECONDS = BEATS.seam;
export const OPENING_SEAT = "stalls-F-9";

export type OpeningPhase = "gate" | "film" | "hold" | "ride" | "title" | "done";

/** Phase at a story time. "hold" is not a story phase: see holdState. */
export function phaseAt(story: number): OpeningPhase {
  if (story < 0) return "gate";
  if (story < BEATS.seam) return "film";
  if (story < BEATS.rideEnd) return "ride";
  if (story < BEATS.end) return "title";
  return "done";
}

/** At the seam: keep holding the bloom until the live scene is ready, but never past HOLD_MAX. */
export function holdState(waited: number, liveReady: boolean): "hold" | "go" {
  return liveReady || waited >= HOLD_MAX ? "go" : "hold";
}

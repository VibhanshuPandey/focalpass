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

/** How far the picture may drift from the story clock before it is put back, seconds. */
export const DRIFT_MAX = 0.3;
/** How long the video may buffer before the film gives up and lands in the seat view, seconds. */
export const STALL_MAX = 0.6;

/**
 * Keeps the rendered close-ups on the story clock (the sound runs on it): "resync" seeks the video to
 * the story time, "give-up" ends the opening (never sound over a frozen picture). The last 0.1 s is
 * white anyway and is left alone.
 */
export function filmCheck(story: number, videoTime: number, buffering: boolean, bufferingFor: number): "ok" | "resync" | "give-up" {
  if (buffering) return bufferingFor > STALL_MAX ? "give-up" : "ok";
  if (story > VIDEO_SECONDS - 0.1) return "ok";
  return Math.abs(story - videoTime) > DRIFT_MAX ? "resync" : "ok";
}

import { kit } from "./kitManifest";
import type { SeatType } from "./schema";

export type EyeOffset = {
  /** Eye height above the seat's floor point, metres. */
  up: number;
  /** How far the eye sits behind the seat origin (away from the screen), metres. */
  back: number;
  /** Head pitch up toward the screen, degrees. */
  pitchDeg: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Eye point for a seat type at recline t (0 upright .. 1 fully reclined; linear). Kit space: -Z is away from the screen. */
export function eyeOffset(type: SeatType, recline: number): EyeOffset {
  if (type === "standard") {
    const [, up, z] = kit.standard.eye;
    return { up, back: -z || 0, pitchDeg: 0 };
  }
  const t = clamp01(recline);
  const { upright, reclined } = kit.recliner.eye;
  const [p0, p1] = kit.recliner.headPitchDeg;
  return {
    up: lerp(upright[1], reclined[1], t),
    back: lerp(-upright[2], -reclined[2], t) || 0,
    pitchDeg: lerp(p0, p1, t),
  };
}

export const SEAT_WIDTH: Record<SeatType, number> = {
  standard: kit.standard.width,
  recliner: kit.recliner.width,
};

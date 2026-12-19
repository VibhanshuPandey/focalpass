import { kit } from "./kitManifest";
import { eyeOffset, type EyeOffset } from "./seatTypes";

/** 4x4 matrix, column-major (three.js Matrix4.elements layout). */
export type Mat4 = number[];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Translation (x, y, z) times a rotation of `deg` about +X. */
function trX(x: number, y: number, z: number, deg: number): Mat4 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, x, y, z, 1];
}

/**
 * Recliner part transforms relative to the seat origin at recline t (0 upright .. 1 reclined),
 * from the kit manifest: back about its hinge, footrest about its hinge plus the slide, linkage
 * slides with the footrest without turning.
 */
export function reclinePose(t: number): { back: Mat4; footrest: Mat4; linkage: Mat4 } {
  const k = clamp01(t);
  const { hinges, pose } = kit.recliner;
  const [bx, by, bz] = hinges.back;
  const [fx, fy, fz] = hinges.footrest.map((v, i) => v + pose.footrestSlide[i] * k);
  return {
    back: trX(bx, by, bz, lerp(pose.backRotX[0], pose.backRotX[1], k)),
    footrest: trX(fx, fy, fz, lerp(pose.footrestRotX[0], pose.footrestRotX[1], k)),
    linkage: trX(fx, fy, fz, 0),
  };
}

export const reclineEye = (t: number): EyeOffset => eyeOffset("recliner", t);

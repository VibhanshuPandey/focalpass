import { describe, expect, test } from "vitest";
import { reclinePose, reclineEye, type Mat4 } from "@/venue/recline";
import { kit } from "@/venue/kitManifest";

const { hinges, pose } = kit.recliner;
const deg = Math.PI / 180;
const T = (m: Mat4) => [m[12], m[13], m[14]];
/** column-major: apply the rotation part to a direction */
const dir = (m: Mat4, v: number[]) => [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2]);
const close = (a: number[], b: number[], d = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], d));

describe("reclinePose", () => {
  test("upright: back is a pure translation to its hinge", () => {
    const { back } = reclinePose(0);
    close(T(back), hinges.back);
    close(dir(back, [0, 1, 0]), [0, 1, 0]);
    close(dir(back, [0, 0, 1]), [0, 0, 1]);
  });

  test("reclined: back turns -50 deg about +X at its hinge", () => {
    const { back } = reclinePose(1);
    close(T(back), hinges.back);
    close(dir(back, [0, 1, 0]), [0, Math.cos(-50 * deg), Math.sin(-50 * deg)]);
    close(dir(back, [1, 0, 0]), [1, 0, 0]);
  });

  test("reclined: footrest turns -82 deg and slides out; linkage slides without turning", () => {
    const { footrest, linkage } = reclinePose(1);
    const want = hinges.footrest.map((v, i) => v + pose.footrestSlide[i]);
    close(T(footrest), want);
    close(dir(footrest, [0, 1, 0]), [0, Math.cos(-82 * deg), Math.sin(-82 * deg)]);
    close(T(linkage), want);
    close(dir(linkage, [0, 1, 0]), [0, 1, 0]);
    close(dir(linkage, [0, 0, 1]), [0, 0, 1]);
  });

  test("half recline is halfway", () => {
    const { back, footrest } = reclinePose(0.5);
    close(dir(back, [0, 1, 0]), [0, Math.cos(-25 * deg), Math.sin(-25 * deg)]);
    close(T(footrest), hinges.footrest.map((v, i) => v + pose.footrestSlide[i] / 2));
  });

  test("the reclined eye stays at least 0.25 m in front of the reclined back", () => {
    const { back } = reclinePose(1);
    const a0 = kit.recliner.backDeg[0] * deg;
    const upright = [0, Math.sin(a0), Math.cos(a0)]; // backDeg from the seat pan (+Z)
    const along = dir(back, upright);
    // the eye is in seat space; reclineEye gives (up, back) offsets from the seat origin
    const e = reclineEye(1);
    const eye = [0, e.up, -e.back];
    const rel = eye.map((v, i) => v - hinges.back[i]);
    const normal = [0, -along[2], along[1]]; // in the YZ plane, perpendicular to the back, pointing forward
    const sign = normal[2] > 0 ? 1 : -1;
    const d = sign * (rel[1] * normal[1] + rel[2] * normal[2]);
    expect(d).toBeGreaterThanOrEqual(0.25);
  });
});

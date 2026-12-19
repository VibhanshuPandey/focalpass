import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from "three";
import type { Vec3 } from "./layout";
import type { Venue } from "./schema";
import type { CameraPose } from "./camera";

/** An axis-aligned box in hall metres. */
export type Box = { min: Vec3; max: Vec3 };

/** How far the free camera keeps from the side walls and ceiling, the floor, and the screen wall (metres). */
const WALL_GAP = 0.4;
const FLOOR_GAP = 0.3;
const SCREEN_GAP = 1.0;

/**
 * Where the free camera may be (owner 2026-12-06: never beyond the theatre's walls): the hall box inset from the
 * side walls, ceiling and back wall, above the floor, and in front of the screen wall (the screen is at z ~0).
 */
export function hallInterior(venue: Venue): Box {
  const { width, height, backZ } = venue.hall;
  return { min: [-width / 2 + WALL_GAP, FLOOR_GAP, SCREEN_GAP], max: [width / 2 - WALL_GAP, height - WALL_GAP, backZ - WALL_GAP] };
}

export function clampInside(p: Vec3, box: Box): Vec3 {
  return [0, 1, 2].map((i) => Math.min(box.max[i], Math.max(box.min[i], p[i]))) as Vec3;
}

export type ViewSearch = {
  /** points the view should show as many of as it can */
  show: Vec3[];
  /** points it must show (when some candidate can) */
  must?: Vec3[];
  positions: Vec3[];
  targets: Vec3[];
  fovs: number[];
};

/**
 * The candidate view (position x target x vertical fov) that shows the most of `show`, among those that show
 * all of `must`; ties go to the narrower lens, then to the earlier candidate. Deterministic; a few thousand
 * frustum tests, so callers memoise it per aspect.
 */
export function bestView(search: ViewSearch, aspect: number): CameraPose {
  const cam = new PerspectiveCamera(50, aspect, 0.05, 500);
  const m = new Matrix4();
  const f = new Frustum();
  const v = new Vector3();
  const show = search.show.map((p) => new Vector3(...p));
  const must = (search.must ?? []).map((p) => new Vector3(...p));
  let best: { pose: CameraPose; must: boolean; shown: number } | null = null;
  for (const position of search.positions)
    for (const target of search.targets) {
      cam.position.set(...position);
      cam.lookAt(v.set(...target));
      cam.updateMatrixWorld();
      for (const fov of search.fovs) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
        f.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        const okMust = must.every((p) => f.containsPoint(p));
        const shown = show.filter((p) => f.containsPoint(p)).length;
        const better =
          !best ||
          (okMust && !best.must) ||
          (okMust === best.must && (shown > best.shown || (shown === best.shown && fov < best.pose.fov)));
        if (better) best = { pose: { position, target, fov }, must: okMust, shown };
      }
    }
  return best!.pose;
}

export function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let x = from; x <= to + 1e-9; x += step) out.push(Math.round(x * 1000) / 1000);
  return out;
}

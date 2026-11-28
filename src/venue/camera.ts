import type { Venue } from "./schema";
import type { Layout, Seat, Section, Vec3 } from "./layout";
import { eyeOffset } from "./seatTypes";

export type CameraPose = { position: Vec3; target: Vec3; fov: number };

/** Standard seat eye height, from the kit manifest. */
export const EYE_HEIGHT = eyeOffset("standard", 0).up;
export const SEAT_FOV = 70;
export const OVERVIEW_FOV = 50;

export function screenCenter(venue: Venue): Vec3 {
  return [0, venue.screen.elevation + venue.screen.height / 2, 0];
}

/** Eye point of a seat at recline t: up from the floor point, and "back" away from the screen along the seat's facing. */
export function eyePoint(seat: Seat, recline = 0): Vec3 {
  const e = eyeOffset(seat.seatType, recline);
  const [x, y, z] = seat.position;
  return [x - e.back * Math.sin(seat.rotationY), y + e.up, z - e.back * Math.cos(seat.rotationY)];
}

/** Seat view: eye point (recline-aware), looking at the screen centre. */
export function seatPose(seat: Seat, venue: Venue, recline = 0): CameraPose {
  return { position: eyePoint(seat, recline), target: screenCenter(venue), fov: SEAT_FOV };
}

type Sphere = { center: Vec3; radius: number };

function boundingSphere(points: Vec3[]): Sphere {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
  }
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  let radius = 0;
  for (const p of points) radius = Math.max(radius, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]));
  return { center, radius: Math.max(radius, 1) };
}

/** Places the camera along `dir` from the sphere centre, far enough that the sphere fits both FOVs. */
function fit(sphere: Sphere, dir: Vec3, fov: number, aspect: number, margin = 1.08): CameraPose {
  const v = (fov * Math.PI) / 180;
  const h = 2 * Math.atan(Math.tan(v / 2) * aspect);
  const dist = (sphere.radius * margin) / Math.sin(Math.min(v, h) / 2);
  const len = Math.hypot(...dir);
  const c = sphere.center;
  return {
    position: [c[0] + (dir[0] / len) * dist, c[1] + (dir[1] / len) * dist, c[2] + (dir[2] / len) * dist],
    target: c,
    fov,
  };
}

/** Whole room from high behind the back rows, screen in view. */
export function overviewPose(venue: Venue, layout: Layout, aspect: number): CameraPose {
  const { width, height, elevation } = venue.screen;
  const pts: Vec3[] = layout.seats.map((s) => s.position);
  pts.push([-width / 2, elevation, 0], [width / 2, elevation + height, 0]);
  return fit(boundingSphere(pts), [0, 0.9, 1], OVERVIEW_FOV, aspect);
}

/** One section from above and behind it, close enough to tap single seats. */
export function sectionPose(section: Section, layout: Layout, aspect: number): CameraPose {
  const ids = new Set(section.seatIds);
  const pts = layout.seats.filter((s) => ids.has(s.id)).map((s) => s.position);
  const sphere = boundingSphere(pts);
  return fit(sphere, [sphere.center[0] * 0.15, 1.1, 1], OVERVIEW_FOV, aspect);
}

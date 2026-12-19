import { overviewPose, seatPose, sectionPose, type CameraPose } from "./camera";
import type { Layout, Seat, Vec3 } from "./layout";
import type { Venue } from "./schema";
import { hallInterior } from "./bounds";

/**
 * The seat fly-in: one explicit path shared by the site camera and the Blender inspector (which
 * replays the samples written by `pnpm export:layout`).
 *
 * Position runs along a quadratic Bezier whose control point sits above the seat, higher than both
 * ends: the camera swoops over the rows, then drops into the seat. Position, look target and lens
 * share one smootherstep ease. The flight is a UI transition, not a camera-rig simulation (owner,
 * 2026-12-01): 1.2 s for a short hop, up to 2.5 s for the longest trip, so a visitor comparing seats
 * never waits.
 */
export type FlyPath = { duration: number; at(t: number): CameraPose };
export type FlySample = { t: number; position: Vec3; target: Vec3; fov: number };

/**
 * Canvas aspects the overview fly-in is exported at for the inspector. The 3D stage is 72svh tall on
 * phones (CinemaView), so a 390x664 phone renders at 390 / (0.72 * 664) = 0.82, not 9:19.5; phoneTall
 * keeps 9:19.5 as the narrowest case (the overview pose, and so the path, depends on the aspect when
 * the width limits the fit). Every screen 16:10 or wider uses the 16:10 view (camera.ts viewAspect), so one
 * desktop entry covers laptops and desktops.
 */
export const FLY_ASPECTS = { desktop: 16 / 9, phone: 390 / (0.72 * 664), phoneTall: 9 / 19.5 } as const;

/** The fly-in a visitor sees when tapping a seat from the overview at a given canvas aspect. */
export function overviewFlyIn(venue: Venue, layout: Layout, seat: Seat, aspect: number): FlyPath {
  return flyPath(overviewPose(venue, layout, aspect), seatPose(seat, venue), hallInterior(venue).max[1]);
}

/** The fly-in from the seat's section view (overview -> section -> seat, the usual way in). */
export function sectionFlyIn(venue: Venue, layout: Layout, seat: Seat, aspect: number): FlyPath {
  const section = layout.sections.find((s) => s.id === seat.sectionId);
  if (!section) throw new Error(`no section for ${seat.id}`);
  return flyPath(sectionPose(section, layout, aspect, venue), seatPose(seat, venue), hallInterior(venue).max[1]);
}

export const FLY_MIN = 1.2;
export const FLY_MAX = 2.5;
/** Seconds added per metre of path. */
const FLY_PER_METRE = 0.035;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const smootherstep = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function bezier(p0: Vec3, c: Vec3, p1: Vec3, s: number): Vec3 {
  const u = 1 - s;
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = u * u * p0[i] + 2 * u * s * c[i] + s * s * p1[i];
  return out;
}

/**
 * `ceiling`: the highest the camera may go (hallInterior's top, owner 2026-12-06: never beyond the walls). Both
 * ends are below it and the arc's control point is capped at it, so the whole curve stays below (a quadratic
 * Bezier lies inside the hull of its three points).
 */
export function flyPath(from: CameraPose, to: CameraPose, ceiling = Infinity): FlyPath {
  const p0 = from.position;
  const p1 = to.position;
  const horizontal = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
  // Rise a little above the higher end (more for longer trips) so a seat-to-seat hop arcs over the
  // rows between them; the control point stands over the seat, so the end of the flight is a drop.
  const lift = clamp(0.1 * horizontal, 1.5, 4);
  const control: Vec3 = [p1[0], Math.min(ceiling, Math.max(p0[1], p1[1]) + lift), p1[2]];

  let length = 0;
  let prev = p0;
  for (let i = 1; i <= 32; i++) {
    const q = bezier(p0, control, p1, i / 32);
    length += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    prev = q;
  }
  const duration = clamp(FLY_MIN + FLY_PER_METRE * length, FLY_MIN, FLY_MAX);

  return {
    duration,
    at(t: number): CameraPose {
      const k = smootherstep(clamp(t / duration, 0, 1));
      if (k === 0) return { position: [...p0], target: [...from.target], fov: from.fov };
      if (k === 1) return { position: [...p1], target: [...to.target], fov: to.fov };
      return {
        position: bezier(p0, control, p1, k),
        target: lerp3(from.target, to.target, k),
        fov: from.fov + (to.fov - from.fov) * k,
      };
    },
  };
}

/** The path at a fixed frame rate, first sample at 0 and last exactly at the end. */
export function sampleFlyPath(p: FlyPath, fps = 30): FlySample[] {
  const n = Math.ceil(p.duration * fps);
  const out: FlySample[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i === n ? p.duration : i / fps;
    const pose = p.at(t);
    out.push({ t, ...pose });
  }
  return out;
}

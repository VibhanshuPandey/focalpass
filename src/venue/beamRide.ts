import { screenCenter, seatPose, type CameraPose } from "./camera";
import type { Seat, Vec3 } from "./layout";
import type { Venue } from "./schema";
import type { FlyPath } from "./flyPath";
import { BEATS } from "@/opening/timeline";

/** Lens just inside the hall at the centre projection port (hall.ts places SM_ProjectionPort at x 0, CEIL - 2.1). */
const PORT_INSET = 0.35;
const PORT_FOV = 40;
/** How far the ride keeps to the beam before it bends toward the seat, metres. */
const BEAM_RUN = 7;
/** Height above the seat eye the ride drops in from, metres. */
const DROP = 2;

/**
 * Where the live opening starts: the projector's point of view at the port, looking down the beam at
 * the screen centre. The Blender film passes through exactly this pose at the seam (art/opening reads
 * it from the layout export), so the crossfade into the live hall has no jump.
 */
export function portPose(venue: Venue): CameraPose {
  return { position: [0, venue.hall.height - 2.1, venue.hall.backZ - PORT_INSET], target: screenCenter(venue), fov: PORT_FOV };
}

/** Metres per second the ride starts at: the rendered film arrives at the port moving this fast. */
export const RIDE_START_SPEED = 1.0;

/**
 * The projector's beam in the live hall for the whole ride (2026-12-06; v3 had it for the first second only, too
 * faint to see): the render's beam carries on past the port, so the live hall's does too. While the camera is
 * inside the cone it stays at the seam level (matched to the film); as the ride drops out under it, it rises to
 * the shaft level so the beam reads as a shaft running overhead to the screen; it fades out as the ride lands.
 * One mesh, one draw call, only mounted while it is visible (scene draw calls sit near the 60 cap).
 */
export const PORT_BEAM_SECONDS = BEATS.rideEnd - BEATS.seam;
/** The beam starts to fade this many seconds into the ride, gone at PORT_BEAM_SECONDS. */
export const PORT_BEAM_FADE_FROM = 3.0;
/** Opacity of the additive shaft at the port; ~0.1 reads as dust in a lit shaft, not a cone (tuned against the film's seam brightness). */
export const PORT_BEAM_PEAK = 0.06;
/** Opacity once the camera is well outside the cone, looking at the shaft from the side. */
export const PORT_BEAM_SHAFT = 0.5;
/** Half of the render's 10 degree spot (art/opening/build_opening.py BEAM_SPOT_DEG; the layout export carries it). */
export const PORT_BEAM_HALF_ANGLE = (5 * Math.PI) / 180;
/** The beam stops this far short of the screen centre: the curved screen's edges bow toward the audience and would hide a cap that reached it. */
const BEAM_SHORT_OF_SCREEN = 0.6;
/** The projector's lens sits this far behind the hall face of the back wall (art/opening/booth.py: 0.3 wall + 1.2). */
const LENS_BEHIND_HALL_FACE = 1.5;

/** 0 while the camera is inside the beam (looking down it), 1 once it is well outside (seeing the shaft from the side). */
export function portBeamSide(outside: number): number {
  return smooth((outside - 1) / 1.5);
}

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/**
 * Opacity of the hall beam this many seconds into the ride (negative: held at the port before the ride starts).
 * outside = how far the camera is from the beam axis in cone radii (portBeamOutside): <= 1 inside the beam.
 */
export function portBeamAlpha(elapsed: number, outside = 0): number {
  const level = PORT_BEAM_PEAK + (PORT_BEAM_SHAFT - PORT_BEAM_PEAK) * portBeamSide(outside);
  if (!(elapsed > 0)) return level;
  if (elapsed >= PORT_BEAM_SECONDS) return 0;
  return level * (1 - smooth((elapsed - PORT_BEAM_FADE_FROM) / (PORT_BEAM_SECONDS - PORT_BEAM_FADE_FROM)));
}

/** Camera distance from the beam axis in cone radii at the camera's own distance along the beam (1 = on the cone's edge). */
export function portBeamOutside(shape: PortBeamShape, cam: Vec3): number {
  const d: Vec3 = [shape.end[0] - shape.apex[0], shape.end[1] - shape.apex[1], shape.end[2] - shape.apex[2]];
  const n = Math.hypot(d[0], d[1], d[2]);
  const rel: Vec3 = [cam[0] - shape.apex[0], cam[1] - shape.apex[1], cam[2] - shape.apex[2]];
  const a = (rel[0] * d[0] + rel[1] * d[1] + rel[2] * d[2]) / n;
  const r = Math.hypot(rel[0] - (d[0] / n) * a, rel[1] - (d[1] / n) * a, rel[2] - (d[2] / n) * a);
  return r / Math.max(1e-4, a * Math.tan(PORT_BEAM_HALF_ANGLE));
}

export type PortBeamShape = {
  /** the lens */
  apex: Vec3;
  /** where the beam leaves the port (the hall face of the wall) */
  mouth: Vec3;
  /** where the beam stops, just short of the screen centre */
  end: Vec3;
  mouthRadius: number;
  endRadius: number;
};

/** The cone of the projector's beam between the port and the screen, on the same line as the ride starts on. */
export function portBeamShape(venue: Venue): PortBeamShape {
  const from = portPose(venue);
  const screen = screenCenter(venue);
  const p = from.position;
  const d: Vec3 = [screen[0] - p[0], screen[1] - p[1], screen[2] - p[2]];
  const dl = Math.hypot(d[0], d[1], d[2]);
  const end: Vec3 = [screen[0] - (d[0] / dl) * BEAM_SHORT_OF_SCREEN, screen[1] - (d[1] / dl) * BEAM_SHORT_OF_SCREEN, screen[2] - (d[2] / dl) * BEAM_SHORT_OF_SCREEN];
  const at = (z: number): Vec3 => {
    const k = (z - p[2]) / d[2];
    return [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
  };
  const apex = at(venue.hall.backZ + LENS_BEHIND_HALL_FACE);
  const mouth = at(venue.hall.backZ);
  const len = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return {
    apex,
    mouth,
    end,
    mouthRadius: len(apex, mouth) * Math.tan(PORT_BEAM_HALF_ANGLE),
    endRadius: len(apex, end) * Math.tan(PORT_BEAM_HALF_ANGLE),
  };
}

/** Quintic ease with k(0)=0, k'(0)=a, k''(0)=0, k(1)=1, k'(1)=k''(1)=0. */
const easeFrom = (u: number, a: number) => {
  const u3 = u * u * u;
  return u3 * (u * (u * 6 - 15) + 10) + a * (u - 6 * u3 + 8 * u3 * u - 3 * u3 * u * u);
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function cubic(p0: Vec3, c1: Vec3, c2: Vec3, p1: Vec3, s: number): Vec3 {
  const u = 1 - s;
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = u * u * u * p0[i] + 3 * u * u * s * c1[i] + 3 * u * s * s * c2[i] + s * s * s * p1[i];
  return out;
}

/**
 * The beam ride: out of the port along the projector beam, then a curve down into the seat's eye.
 * The look target stays on the screen centre the whole way (both ends look there); the lens widens
 * from the projector's 40 deg to the seat view's. One smootherstep ease, wall clock, 5 s.
 */
export function beamRide(venue: Venue, seat: Seat): FlyPath {
  const from = portPose(venue);
  const to = seatPose(seat, venue);
  const p0 = from.position;
  const p1 = to.position;
  const sc = from.target;
  const d = [sc[0] - p0[0], sc[1] - p0[1], sc[2] - p0[2]];
  const n = Math.hypot(d[0], d[1], d[2]);
  const c1: Vec3 = [p0[0] + (d[0] / n) * BEAM_RUN, p0[1] + (d[1] / n) * BEAM_RUN, p0[2] + (d[2] / n) * BEAM_RUN];
  const c2: Vec3 = [p1[0], p1[1] + DROP, p1[2]];
  const duration = BEATS.rideEnd - BEATS.seam;
  // speed at the start = |dP/dk at k=0| * k'(0) / duration, and |dP/dk(0)| = 3 * BEAM_RUN
  const a = Math.min(1.8, (RIDE_START_SPEED * duration) / (3 * BEAM_RUN));
  return {
    duration,
    at(t: number): CameraPose {
      const k = easeFrom(clamp01(t / duration), a);
      if (k === 0) return { position: [...p0], target: [...from.target], fov: from.fov };
      if (k === 1) return { position: [...p1], target: [...to.target], fov: to.fov };
      return { position: cubic(p0, c1, c2, p1, k), target: [...sc], fov: from.fov + (to.fov - from.fov) * k };
    },
  };
}

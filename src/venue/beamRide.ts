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
 * A faint beam in the live hall for the first second of the ride (v3 fixes): the render's beam carries on past
 * the port, so the live hall must too, fading to nothing as the camera leaves the port. One mesh, one draw call,
 * only mounted while it is visible (scene draw calls sit near the 60 cap).
 */
export const PORT_BEAM_SECONDS = 1.0;
/** Opacity of the additive shaft at the port; ~0.1 reads as dust in a lit shaft, not a cone (tuned against the film's seam brightness). */
export const PORT_BEAM_PEAK = 0.12;
/** Half of the render's 10 degree spot (art/opening/build_opening.py BEAM_SPOT_DEG; the layout export carries it). */
export const PORT_BEAM_HALF_ANGLE = (5 * Math.PI) / 180;
/** The beam stops this far short of the screen centre: the curved screen's edges bow toward the audience and would hide a cap that reached it. */
const BEAM_SHORT_OF_SCREEN = 0.6;
/** The projector's lens sits this far behind the hall face of the back wall (art/opening/booth.py: 0.3 wall + 1.2). */
const LENS_BEHIND_HALL_FACE = 1.5;

/** Opacity of the hall beam this many seconds into the ride (negative: held at the port before the ride starts). */
export function portBeamAlpha(elapsed: number): number {
  if (!(elapsed > 0)) return PORT_BEAM_PEAK;
  if (elapsed >= PORT_BEAM_SECONDS) return 0;
  const x = 1 - elapsed / PORT_BEAM_SECONDS;
  return PORT_BEAM_PEAK * x * x * (3 - 2 * x);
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

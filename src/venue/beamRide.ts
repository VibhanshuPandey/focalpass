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
 * the screen centre. The Blender close-ups end on exactly this pose (art/opening reads it from the
 * layout export), so the hand-over at the bloom has no jump.
 */
export function portPose(venue: Venue): CameraPose {
  return { position: [0, venue.hall.height - 2.1, venue.hall.backZ - PORT_INSET], target: screenCenter(venue), fov: PORT_FOV };
}

const smootherstep = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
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
  return {
    duration,
    at(t: number): CameraPose {
      const k = smootherstep(clamp01(t / duration));
      if (k === 0) return { position: [...p0], target: [...from.target], fov: from.fov };
      if (k === 1) return { position: [...p1], target: [...to.target], fov: to.fov };
      return { position: cubic(p0, c1, c2, p1, k), target: [...sc], fov: from.fov + (to.fov - from.fov) * k };
    },
  };
}

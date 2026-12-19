import { kit, type LodPolicy } from "./kitManifest";
import type { Seat, Vec3 } from "./layout";

export type Lod = 0 | 1 | 2;

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * Level of detail per seat (index = seat index): 0 hero for the selected seat and its
 * heroInstances - 1 nearest seats (horizontal distance to the selected seat); otherwise 1 when the
 * seat is within lod1Within of the eye (horizontal), else 2.
 */
export function assignLods(seats: Seat[], eye: Vec3, policy: LodPolicy, selectedId?: string): Uint8Array {
  const out = new Uint8Array(seats.length);
  seats.forEach((s, i) => {
    out[i] = flat(s.position, eye) < policy.lod1Within ? 1 : 2;
  });
  const sel = selectedId === undefined ? -1 : seats.findIndex((s) => s.id === selectedId);
  if (sel < 0) return out;
  const at = seats[sel].position;
  const nearest = seats
    .map((s, i) => ({ i, d: i === sel ? -1 : flat(s.position, at) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, policy.heroInstances);
  for (const { i } of nearest) out[i] = 0;
  return out;
}

/** Seat triangles drawn for a LOD assignment, from the manifest's per-level counts. */
export function venueTriangles(seats: Seat[], lods: Uint8Array): number {
  let t = 0;
  seats.forEach((s, i) => {
    t += kit[s.seatType].tris[lods[i]];
  });
  return t;
}

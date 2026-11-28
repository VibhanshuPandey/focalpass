import { BoxGeometry, PlaneGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Band, Flight } from "@/venue/hall";
import { riserGeometry } from "../geometry";

/** Curved stadium step under a row (same maths as the phase-1 riser). */
export function bandGeometry(band: Band): BufferGeometry {
  return riserGeometry(band.centreZ, band.inner, band.outer, band.halfAngle, band.height);
}

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/** A flight split by material: carpeted solid steps (+ landing) and metal nosing strips, placed in engine space. */
export function flightParts(f: Flight): { carpet: BufferGeometry; nosing: BufferGeometry } {
  const rise = (f.y1 - f.y0) / f.risers;
  const tread = (f.z1 - f.z0) / f.risers;
  const steps: BufferGeometry[] = [];
  const noses: BufferGeometry[] = [];
  for (let i = 0; i < f.risers; i++) {
    const z = f.z0 + i * tread;
    const top = f.y0 + (i + 1) * rise;
    steps.push(box(f.x0, f.x1, 0, top, z, z + tread));
    noses.push(box(f.x0 + 0.002, f.x1 - 0.002, top - 0.003, top + 0.004, z - 0.004, z + 0.03));
  }
  if (f.landing > 0) steps.push(box(f.x0, f.x1, 0, f.y1, f.z1, f.z1 + f.landing));
  const place = (g: BufferGeometry) => g.rotateY(f.rotationY).translate(...f.origin);
  const carpet = place(mergeGeometries(steps));
  const nosing = place(mergeGeometries(noses));
  for (const g of [...steps, ...noses]) g.dispose();
  return { carpet, nosing };
}

/** Flight as one geometry: group 0 carpet, group 1 nosing. */
export function flightGeometry(f: Flight): BufferGeometry {
  const { carpet, nosing } = flightParts(f);
  const g = mergeGeometries([carpet, nosing], true);
  carpet.dispose();
  nosing.dispose();
  return g;
}

/**
 * Floor, side walls, ceiling, back wall and screen wall of the room. Walls and ceiling are single
 * planes facing into the room, so a camera outside the room sees straight in (cutaway).
 */
export function shellGeometry(hall: { width: number; backZ: number; height: number }): { floor: BufferGeometry; walls: BufferGeometry } {
  const W = hall.width / 2;
  const B = hall.backZ;
  const H = hall.height;
  const D = B + 1.5;
  const floor = box(-W, W, -0.05, 0, -1.5, B);
  const parts = [
    new PlaneGeometry(D, H).rotateY(Math.PI / 2).translate(-W, H / 2, (B - 1.5) / 2),
    new PlaneGeometry(D, H).rotateY(-Math.PI / 2).translate(W, H / 2, (B - 1.5) / 2),
    new PlaneGeometry(2 * W, D).rotateX(Math.PI / 2).translate(0, H, (B - 1.5) / 2),
    new PlaneGeometry(2 * W, H).rotateY(Math.PI).translate(0, H / 2, B),
    new PlaneGeometry(2 * W, H).translate(0, H / 2, -1.5),
  ];
  const walls = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return { floor, walls };
}

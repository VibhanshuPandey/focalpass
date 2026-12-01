import { kit } from "./kitManifest";
import type { Layout, Seat, Vec3 } from "./layout";
import type { Tier, Venue } from "./schema";
import { rowFloorY } from "./rake";

/** A kit hall module instance in engine space. Rotation is a three.js Euler in order "YXZ". */
export type Placement = {
  module: string;
  position: Vec3;
  rotationY: number;
  rotationX: number;
  rotationZ: number;
  /** glTF-local scale of the module. */
  scale: Vec3;
};

/** Curved stadium step under a row: annular sector centred on (0, centreZ), from the floor up to height. */
export type Band = {
  tierId: string;
  row: string;
  centreZ: number;
  inner: number;
  outer: number;
  halfAngle: number;
  height: number;
};

/**
 * Straight flight in its own frame (origin + rotationY, local +z climbs): risers from (z0, y0) up
 * to (z1, y1), then `landing` metres of level top past z1.
 */
export type Flight = {
  id: string;
  origin: Vec3;
  rotationY: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  risers: number;
  landing: number;
};

export type HallLayout = { placements: Placement[]; bands: Band[]; flights: Flight[] };

type M3 = number[][];
const mul = (a: M3, b: M3): M3 => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const rx = (t: number): M3 => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
const ry = (t: number): M3 => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
const rz = (t: number): M3 => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
/** glTF local (x, y, z) -> Blender local (x, -z, y). */
const GLTF_TO_BLENDER: M3 = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
/** Blender (X, Y, Z) -> engine (-X, Z, Y): a proper rotation, so handedness is kept. */
const BLENDER_TO_ENGINE: M3 = [[-1, 0, 0], [0, 0, 1], [0, 1, 0]];
const clean = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);

/**
 * Converts a placement written the way art/kit/vignette.py writes it (Blender location, XYZ Euler,
 * object scale) into engine space.
 */
export function blenderToEngine(module: string, loc: Vec3, euler: Vec3 = [0, 0, 0], scale: Vec3 = [1, 1, 1]): Placement {
  const rB = mul(rz(euler[2]), mul(ry(euler[1]), rx(euler[0])));
  const m = mul(BLENDER_TO_ENGINE, mul(rB, GLTF_TO_BLENDER));
  const m12 = Math.max(-1, Math.min(1, m[1][2]));
  const x = Math.asin(-m12);
  let y: number;
  let z: number;
  if (Math.abs(m12) < 0.9999999) {
    y = Math.atan2(m[0][2], m[2][2]);
    z = Math.atan2(m[1][0], m[1][1]);
  } else {
    y = Math.atan2(-m[2][0], m[0][0]);
    z = 0;
  }
  return {
    module,
    position: [clean(-loc[0]), clean(loc[2]), clean(loc[1])],
    rotationY: clean(y),
    rotationX: clean(x),
    rotationZ: clean(z),
    scale: [scale[0], scale[2], scale[1]],
  };
}

export type Surface = "ceiling" | "back" | "left" | "right" | "interior";
type HallBox = { width: number; backZ: number; height: number };
const ON = 0.05;

/** Which room surface a module is mounted on (wall/ceiling modules sit on the plane). */
export function mountSurface(p: Placement, hall: HallBox): Surface {
  const [x, y, z] = p.position;
  if (y >= hall.height - ON) return "ceiling";
  if (z >= hall.backZ - ON) return "back";
  if (x <= -hall.width / 2 + ON) return "left";
  if (x >= hall.width / 2 - ON) return "right";
  return "interior";
}

/**
 * How far inside a surface the camera must be before that surface (and its modules) shows again.
 * Fly-ins enter the room through the cut-away ceiling (overview) or side and back walls (section
 * views); without the zone the surface reappears within centimetres of the lens. Found by the seat
 * inspector, 2026-12-01. No seat eye is within 1 m of a wall or the ceiling, so seat views keep all.
 */
export const CUTAWAY_ZONE = 1;

/** Surfaces the camera is outside of, or just inside: their modules are hidden so the cutaway view sees in. */
export function hiddenSurfaces(eye: Vec3, hall: HallBox): Surface[] {
  const out: Surface[] = [];
  if (eye[1] > hall.height - CUTAWAY_ZONE) out.push("ceiling");
  if (eye[2] > hall.backZ - CUTAWAY_ZONE) out.push("back");
  if (eye[0] < -hall.width / 2 + CUTAWAY_ZONE) out.push("left");
  if (eye[0] > hall.width / 2 - CUTAWAY_ZONE) out.push("right");
  return out;
}

/**
 * Depth of the band in front of the seat origin (seat + legroom), metres. Recliners: the extended
 * footrest reaches 0.86 m, plus a 0.3 m walkway in front of it (seat inspector, 2026-12-01).
 */
const SEAT_FRONT = { standard: 0.55, recliner: 1.2 } as const;
/** Clear cross-aisle behind the last row of a lower tier, metres. */
const CROSS_AISLE = 1.2;
/** Largest aisle step riser, metres. */
const STEP_MAX = 0.178;
const STAIR_WIDTH = 1.8;

const rowSpan = (tier: Tier, r: number) => {
  const row = tier.rows[r];
  return (row.seats - 1) * tier.seatSpacingX + row.aisles.length * tier.aisleWidth;
};

/** Port of art/kit/vignette.py's placement rules (the review hall the owner approved, 2026-11-27). */
export function layoutHall(venue: Venue, layout: Layout): HallLayout {
  const placements: Placement[] = [];
  const bands: Band[] = [];
  const flights: Flight[] = [];
  const WALL = venue.hall.width / 2;
  const BACK = venue.hall.backZ;
  const CEIL = venue.hall.height;
  const sr = kit.hall.stairRail;
  const place = (module: string, loc: Vec3, yaw = 0, scale: Vec3 = [1, 1, 1], euler?: Vec3) =>
    placements.push(blenderToEngine(module, loc, euler ?? [0, 0, yaw], scale));

  const stalls = venue.tiers.find((t) => t.seatType === "standard") ?? venue.tiers[0];
  const rec = venue.tiers.find((t) => t.seatType === "recliner");
  const top = venue.tiers[venue.tiers.length - 1];
  const topY = rowFloorY(top, top.rows.length - 1);

  // curved stadium steps
  venue.tiers.forEach((tier, ti) => {
    const cy = tier.baseZ - tier.curveRadius;
    const front = SEAT_FRONT[tier.seatType];
    const isTop = tier === top;
    const next = venue.tiers[ti + 1];
    tier.rows.forEach((row, r) => {
      const rad = tier.curveRadius + r * tier.rowSpacingZ;
      const r0 = rad - front;
      const last = r === tier.rows.length - 1;
      let r1 = r0 + tier.rowSpacingZ;
      // top tier runs to the back wall; a lower tier's last row floors the cross-aisle up to the next riser
      if (last) r1 = isTop ? BACK - cy + 2 : Math.max(rad + CROSS_AISLE, next.baseZ - SEAT_FRONT[next.seatType] - cy + 0.3);
      const y = rowFloorY(tier, r);
      if (y <= 0) return;
      let half = Math.asin(Math.min(1, WALL / r1));
      if (tier.seatType === "standard") half = Math.min(half, (rowSpan(tier, r) / 2 + 0.45) / r1);
      bands.push({ tierId: tier.id, row: row.label, centreZ: cy, inner: r0, outer: r1, halfAngle: half, height: y });
    });
  });

  // wall dressing: panels, coves, speakers, exits (+ doors)
  const backFloor = topY;
  for (const side of [-1, 1]) {
    const yaw = (-Math.PI / 2) * side;
    const x = side * WALL;
    for (let j = 0; j < Math.floor((BACK - 0.5) / 1.2); j++) {
      place("SM_WallPanel", [x, 0.3 + 1.2 * j, 0], yaw);
      place("SM_WallPanel", [x, 0.3 + 1.2 * j, 3.0], yaw);
    }
    for (let j = 0; j < Math.floor((BACK - 0.5) / 2.0); j++) place("SM_CoveStrip", [x, 0.5 + 2.0 * j, 6.0], yaw);
    for (const y of [4, 8, 12, 16, BACK - 1]) place("SM_Speaker", [x, y, 7.2], yaw);
    place("SM_ExitSign", [x, 1.2, 2.45], yaw);
    place("SM_ExitSign", [x, BACK - 1.9, backFloor + 2.45], yaw);
    place("SM_ExitDoor", [x, 1.2, 0], yaw);
    place("SM_ExitDoor", [x, BACK - 1.9, backFloor], yaw);
  }

  // stalls aisles: each row's rise is split into even steps of at most STEP_MAX; all but the last step
  // stand in front of the row's riser (the riser itself is the last), plus a step light
  {
    const cy = stalls.baseZ - stalls.curveRadius;
    stalls.rows.forEach((row, r) => {
      if (r === 0) return;
      const rad = stalls.curveRadius + r * stalls.rowSpacingZ;
      const r0 = rad - SEAT_FRONT.standard;
      const yPrev = rowFloorY(stalls, r - 1);
      const y = rowFloorY(stalls, r);
      const steps = Math.max(2, Math.ceil((y - yPrev) / STEP_MAX - 1e-9));
      const tread = steps === 2 ? 0.42 : 0.3;
      const span = rowSpan(stalls, r);
      row.aisles.forEach((a, k) => {
        const arcA = (a - 1) * stalls.seatSpacingX + k * stalls.aisleWidth;
        const arcB = a * stalls.seatSpacingX + (k + 1) * stalls.aisleWidth;
        const th = ((arcA + arcB) / 2 - span / 2) / rad;
        const ex = r0 * Math.sin(th);
        const ez = cy + r0 * Math.cos(th);
        flights.push({
          id: `half-${row.label}-${k}`,
          origin: [ex, 0, ez],
          rotationY: th,
          x0: -0.25,
          x1: 0.25,
          z0: -(steps - 1) * tread,
          z1: 0,
          y0: yPrev,
          y1: yPrev + ((y - yPrev) * (steps - 1)) / steps,
          risers: steps - 1,
          landing: 0,
        });
        const X = -ex;
        const Y = ez;
        // face straight down the aisle: the radial direction about the row arcs' centre, not the screen
        place("SM_StepLight", [X, Y - 0.001, y - 0.08], Math.atan2(-X, Y - cy));
      });
    });
  }

  // side-aisle stairs along both walls up to the recliner tier, then the recliner steps
  if (rec) {
    const cyR = rec.baseZ - rec.curveRadius;
    const kFrontR = rec.curveRadius - SEAT_FRONT.recliner;
    const lFrontR = kFrontR + rec.rowSpacingZ;
    const sx1 = WALL - 0.05;
    const sx0 = sx1 - STAIR_WIDTH;
    const xc = (sx0 + sx1) / 2;
    const kFront = cyR + Math.sqrt(kFrontR ** 2 - xc ** 2);
    const nFl = Math.ceil(rec.baseY / 2 / 0.17);
    const rise = rec.baseY / (2 * nFl);
    const tread = (rise * sr.stepTread) / sr.stepRise;
    const scale = rise / sr.stepRise;
    const land = 5 * tread;
    const yF2 = kFront - nFl * tread;
    const yF1 = yF2 - land - (nFl - 1) * tread;
    const hMid = nFl * rise;
    const recL = rowFloorY(rec, 1);
    const klRisers = Math.max(1, Math.ceil((recL - rec.baseY) / STEP_MAX - 1e-9));
    const klRise = (recL - rec.baseY) / klRisers;
    const klTread = sr.stepTread;

    const stairLights = (bx0: number, z0: number, y0: number, n: number, r: number, t: number, every: number) => {
      for (let i = 0; i < n; i += every) place("SM_StepLight", [bx0 + 0.2, z0 + i * t - 0.001, y0 + (i + 1) * r - r / 2]);
    };
    const flight = (id: string, a: number, b: number, z0: number, z1: number, y0: number, y1: number, n: number, landing = 0) =>
      flights.push({ id, origin: [0, 0, 0], rotationY: 0, x0: -b, x1: -a, z0, z1, y0, y1, risers: n, landing });

    for (const side of [-1, 1]) {
      const name = side === 1 ? "L" : "R"; // Blender +X is engine -x (audience left)
      const [a, b] = [side * sx0, side * sx1].sort((p, q) => p - q);
      const lFront = cyR + Math.sqrt(lFrontR ** 2 - xc ** 2);
      flight(`side-${name}-1`, a, b, yF1, yF1 + nFl * tread, 0, hMid, nFl, yF2 - (yF1 + nFl * tread));
      stairLights(a, yF1, 0, nFl, rise, tread, 2);
      flight(`side-${name}-2`, a, b, yF2, kFront, hMid, rec.baseY, nFl);
      stairLights(a, yF2, hMid, nFl, rise, tread, 2);
      flight(`side-${name}-KL`, a, b, lFront - klRisers * klTread, lFront, rec.baseY, recL, klRisers);
      stairLights(a, lFront - klRisers * klTread, rec.baseY, klRisers, klRise, klTread, 1);

      for (const x of [side * (sx0 + 0.06), side * (sx1 - 0.08)]) {
        const pieces: [string, number, number][] = [];
        for (let i = 0; i < nFl - 1; i++) pieces.push([sr.module, yF1 + i * tread, (i + 1) * rise]);
        const yLast1 = yF1 + (nFl - 1) * tread;
        const landN = Math.round((yF2 - tread - yLast1) / tread);
        for (let j = 0; j < landN; j++) pieces.push([sr.level, yLast1 + j * tread, hMid]);
        for (let i = -1; i < nFl - 1; i++) pieces.push([sr.module, yF2 + i * tread, hMid + (i + 1) * rise]);
        const yTop = yF2 + (nFl - 1) * tread;
        for (let j = 0; j < 4; j++) pieces.push([sr.level, yTop + j * tread, rec.baseY]);
        for (const [mod, y, z] of pieces) place(mod, [x, y, z], 0, [scale, scale, scale]);
        const posts: [number, number][] = [[yF1, rise]];
        for (let i = sr.postEvery; i < nFl - 1; i += sr.postEvery) posts.push([yF1 + i * tread, (i + 1) * rise]);
        posts.push([yLast1, hMid], [yF2 - tread, hMid]);
        for (let i = sr.postEvery - 1; i < nFl - 1; i += sr.postEvery) posts.push([yF2 + i * tread, hMid + (i + 1) * rise]);
        posts.push([yTop, rec.baseY], [yTop + 4 * tread, rec.baseY]);
        for (const [y, z] of posts) place(sr.post, [x, y, z], 0, [1, 1, scale]);
      }
    }

    // centre recliner aisle K -> L, with a rail
    const lC = cyR + lFrontR;
    flight("centre-KL", -0.5, 0.5, lC - klRisers * klTread, lC, rec.baseY, recL, klRisers);
    stairLights(-0.5, lC - klRisers * klTread, rec.baseY, klRisers, klRise, klTread, 1);
    const klScale = klRise / sr.stepRise;
    for (let i = 0; i < klRisers - 1; i++)
      place(sr.module, [0.45, lC - klRisers * klTread + i * klTread, rec.baseY + (i + 1) * klRise], 0, [1, klTread / sr.stepTread, klScale]);
    place(sr.post, [0.45, lC - klRisers * klTread, rec.baseY + klRise], 0, [1, 1, klScale]);
    place(sr.post, [0.45, lC - klTread, rec.baseY + klRisers * klRise], 0, [1, 1, klScale]);

    // no rail along the recliner tier's front edge: at 0.9 m it crossed row K's sightline to the
    // screen (owner, 2026-11-28); the side stairs keep their rails
  }

  // front of house: masking curtains, stage, velour frame round the screen, masking tracks
  const scr = venue.screen;
  const R = scr.curveRadius;
  const halfW = scr.width / 2;
  const scrTop = scr.elevation + scr.height;
  for (const side of [-1, 1])
    for (let j = 0; j < 2; j++) place("SM_MaskCurtain", [side * (halfW + 0.5 + j * 0.98), 0.35 + j * 0.02, scrTop + 0.2]);
  const stageN = Math.floor(WALL);
  for (let k = 0; k < stageN; k++) place("SM_StageSegment", [(k - (stageN - 1) / 2) * 2.0, 2.2, 0], Math.PI);
  const baffleN = Math.round(scr.width);
  for (let k = 0; k < baffleN; k++) {
    const t = (k - (baffleN - 1) / 2) / R;
    place("SM_BaffleSegment", [R * Math.sin(t), R - R * Math.cos(t), scrTop + 0.4], Math.PI + t);
  }
  for (const side of [-1, 1]) {
    const t = (side * (halfW + 0.4)) / R;
    for (let k = 0; k < Math.ceil(scr.height + 1.2); k++)
      place("SM_BaffleSegment", [R * Math.sin(t), R - R * Math.cos(t), scr.elevation - 0.6 + k + 0.5], 0, [1, 1, 1], [0, Math.PI / 2, Math.PI + t]);
    place("SM_MaskTrack", [side * (halfW + 0.95), 0.36, scrTop + 0.27]);
  }

  // back of house: panels above the top tier, projection ports, grilles
  const backN = Math.floor((2 * WALL - 1.2) / 1.2);
  for (let j = 0; j < backN; j++) place("SM_WallPanel", [(j - (backN - 1) / 2) * 1.2, BACK, backFloor + 0.05]);
  place("SM_ProjectionPort", [0, BACK, CEIL - 2.1]);
  place("SM_ProjectionPort", [2.2, BACK, CEIL - 2.1]);
  for (const x of [-5.5, 5.5]) place("SM_AirGrille", [x, BACK, CEIL - 1.4]);

  // ceiling: acoustic clouds and slot diffusers
  for (const x of [-5, 0, 5]) for (const y of [4, 7.5, 11, 14.5, 18]) place("SM_CeilingCloud", [x, y, CEIL]);
  for (const x of [-2.5, 2.5]) for (const y of [5.75, 12.75, BACK - 1.3]) place("SM_AirGrille", [x, y, CEIL], 0, [1, 1, 1], [Math.PI / 2, 0, 0]);

  // row plaques on every aisle-end seat
  for (const s of layout.seats) placeRowMarkers(s, place);

  return { placements, bands, flights };
}

function placeRowMarkers(s: Seat, place: (m: string, loc: Vec3, yaw: number) => void) {
  const recl = s.seatType === "recliner";
  const off = recl ? 0.405 : 0.311;
  const [yOff, zOff] = recl ? [-0.2, 0.5] : [0.02, 0.45];
  const X0 = -s.position[0];
  const Y0 = s.position[2];
  const yaw = Math.atan2(-X0, Y0);
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (const [flag, sx, turn] of [
    [s.blockStart, -1, -Math.PI / 2],
    [s.blockEnd, 1, Math.PI / 2],
  ] as const) {
    if (!flag) continue;
    const lx = sx * off;
    place("SM_RowMarker", [X0 + lx * c - yOff * sn, Y0 + lx * sn + yOff * c, s.position[1] + zOff], yaw + turn);
  }
}

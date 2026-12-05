/**
 * Writes art/out/layout/grand-cinema.json: every seat (with its eye points) and the hall layout, so
 * the Blender side and the plan-3 inspector read the same seat positions as the app.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import cinema from "../src/venue/venues/grand-cinema.json";
import { parseVenue } from "../src/venue/schema";
import { layoutVenue, type Seat, type Vec3 } from "../src/venue/layout";
import { layoutHall } from "../src/venue/hall";
import { eyePoint } from "../src/venue/camera";
import { FLY_ASPECTS, overviewFlyIn, sampleFlyPath, sectionFlyIn, type FlySample } from "../src/venue/flyPath";
import { pictureRect } from "../src/venue/screen";
import { PORT_BEAM_HALF_ANGLE, RIDE_START_SPEED, beamRide, portPose } from "../src/venue/beamRide";
import { BARS_OPEN, BEATS, OPENING_SEAT, OVERLAP } from "../src/opening/timeline";

const eyeAt = (seat: Seat, recline: number): Vec3 => eyePoint(seat, recline);

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const seats = layout.seats.map((s) => ({
  ...s,
  eye: eyeAt(s, 0),
  ...(s.seatType === "recliner" ? { eyeReclined: eyeAt(s, 1) } : {}),
}));
// Fly-in to every seat from the overview ("desktop", ...) and from the seat's section view
// ("section:desktop", ...) at each FLY_ASPECTS canvas aspect, 30 fps.
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const round = (s: FlySample) => ({
  t: r4(s.t),
  position: s.position.map(r4),
  target: s.target.map(r4),
  fov: r4(s.fov),
});
const flyIns: Record<string, Record<string, unknown[]>> = {};
for (const s of layout.seats) {
  flyIns[s.id] = Object.fromEntries(
    Object.entries(FLY_ASPECTS).flatMap(([k, aspect]) => [
      [k, sampleFlyPath(overviewFlyIn(venue, layout, s, aspect), 30).map(round)],
      [`section:${k}`, sampleFlyPath(sectionFlyIn(venue, layout, s, aspect), 30).map(round)],
    ]),
  );
}
// The physical screen plus where each picture format lands on it (constant-height masking).
const formats = Object.fromEntries(
  (["scope", "flat"] as const).map((f) => {
    const r = pictureRect(f, venue.screen);
    return [f, { ...r, top: r.bottom + r.height }];
  }),
);
const screen = { ...venue.screen, formats };
// The opening (spec 2026-12-04 v3): the Blender film passes portPose at the seam moving at startSpeed, then
// follows these ride samples for the overlap.
const openingSeat = layout.seats.find((s) => s.id === OPENING_SEAT);
if (!openingSeat) throw new Error(`no seat ${OPENING_SEAT}`);
const opening = {
  seat: OPENING_SEAT,
  beats: BEATS,
  portPose: portPose(venue),
  startSpeed: RIDE_START_SPEED,
  overlap: OVERLAP,
  bars: BARS_OPEN,
  beamHalfAngleDeg: (PORT_BEAM_HALF_ANGLE * 180) / Math.PI,
  ride: sampleFlyPath(beamRide(venue, openingSeat), 30).map(round),
};
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "art", "out", "layout", `${venue.id}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ venue: venue.id, seats, hall: layoutHall(venue, layout), screen, flyIns, opening }));
console.log(`wrote ${out}: ${seats.length} seats`);

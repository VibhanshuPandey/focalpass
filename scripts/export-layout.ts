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
import { eyePoint, overviewPose, seatPose } from "../src/venue/camera";
import { flyPath, sampleFlyPath, type FlySample } from "../src/venue/flyPath";
import { pictureRect } from "../src/venue/screen";

const eyeAt = (seat: Seat, recline: number): Vec3 => eyePoint(seat, recline);

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const seats = layout.seats.map((s) => ({
  ...s,
  eye: eyeAt(s, 0),
  ...(s.seatType === "recliner" ? { eyeReclined: eyeAt(s, 1) } : {}),
}));
// Fly-in from the overview to every seat, at the desktop (16:9) and phone (9:19.5) aspects, 30 fps.
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const round = (s: FlySample) => ({
  t: r4(s.t),
  position: s.position.map(r4),
  target: s.target.map(r4),
  fov: r4(s.fov),
});
const flyIns: Record<string, { desktop: unknown[]; phone: unknown[] }> = {};
for (const s of layout.seats) {
  const to = seatPose(s, venue);
  const at = (aspect: number) => sampleFlyPath(flyPath(overviewPose(venue, layout, aspect), to), 30).map(round);
  flyIns[s.id] = { desktop: at(16 / 9), phone: at(9 / 19.5) };
}
// The physical screen plus where each picture format lands on it (constant-height masking).
const formats = Object.fromEntries(
  (["scope", "flat"] as const).map((f) => {
    const r = pictureRect(f, venue.screen);
    return [f, { ...r, top: r.bottom + r.height }];
  }),
);
const screen = { ...venue.screen, formats };
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "art", "out", "layout", `${venue.id}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ venue: venue.id, seats, hall: layoutHall(venue, layout), screen, flyIns }));
console.log(`wrote ${out}: ${seats.length} seats`);

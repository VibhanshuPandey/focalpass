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

const eyeAt = (seat: Seat, recline: number): Vec3 => eyePoint(seat, recline);

const venue = parseVenue(cinema);
const layout = layoutVenue(venue);
const seats = layout.seats.map((s) => ({
  ...s,
  eye: eyeAt(s, 0),
  ...(s.seatType === "recliner" ? { eyeReclined: eyeAt(s, 1) } : {}),
}));
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "art", "out", "layout", `${venue.id}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ venue: venue.id, seats, hall: layoutHall(venue, layout) }, null, 1));
console.log(`wrote ${out}: ${seats.length} seats`);

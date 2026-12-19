import { z } from "zod";
import { seatFloors } from "./accessibility";
export { rowFloorY } from "./rake";

const num = z.number().finite();
const pos = num.positive();

const rowSchema = z.object({
  label: z.string().min(1),
  seats: z.number().int().positive(),
  /** Gap after seat n (1-based): [6, 16] puts aisles after seats 6 and 16. */
  aisles: z.array(z.number().int()),
  category: z.string().min(1),
  /** Floor height above the row in front, metres (default: the tier's rakeStepY). Ignored on a tier's first row. */
  rise: pos.optional(),
});

const tierSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+$/, "lower-case letters and digits only"),
  name: z.string().min(1),
  /** Floor height of the tier's first row, metres. */
  baseY: num,
  /** Distance of the tier's first row from the screen, metres. */
  baseZ: pos,
  rakeStepY: num.nonnegative(),
  rowSpacingZ: pos,
  /** Arc radius of the first row; later rows add rowSpacingZ each. */
  curveRadius: pos,
  seatSpacingX: pos,
  /** "recliner" tiers draw the recliner kit seat. */
  seatType: z.enum(["standard", "recliner"]).default("standard"),
  /** Extra arc length an aisle adds between blocks, metres. Defaults to seatSpacingX (phase 1). */
  aisleWidth: pos.optional(),
  rows: z.array(rowSchema).min(1),
});

const venueSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: z.literal("cinema"),
    screen: z.object({ width: pos, height: pos, curveRadius: pos, elevation: num.nonnegative() }),
    categories: z.record(
      z.string(),
      z.object({
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        price: num.nonnegative(),
        /** Upholstery colourway of the kit seat. */
        variant: z.enum(["silver", "gold"]).default("silver"),
      }),
    ),
    tiers: z.array(tierSchema).min(1),
    /** The room: width across, back wall distance from the screen, ceiling height (metres). */
    hall: z.object({ width: pos, backZ: pos, height: pos }),
    /** Seat ids that are wheelchair spaces (no seat, step-free) and companion seats beside them. */
    accessibility: z
      .object({ wheelchair: z.array(z.string()).default([]), companion: z.array(z.string()).default([]) })
      .default({ wheelchair: [], companion: [] }),
  })
  .superRefine((v, ctx) => {
    if (v.hall.width < v.screen.width)
      ctx.addIssue({ code: "custom", path: ["hall", "width"], message: "hall is narrower than the screen" });
    const lastRowZ = Math.max(...v.tiers.map((t) => t.baseZ + (t.rows.length - 1) * t.rowSpacingZ));
    if (v.hall.backZ <= lastRowZ)
      ctx.addIssue({ code: "custom", path: ["hall", "backZ"], message: `back wall must be behind the last row (z > ${lastRowZ})` });
    const tierIds = new Set<string>();
    v.tiers.forEach((tier, ti) => {
      if (tierIds.has(tier.id)) ctx.addIssue({ code: "custom", path: ["tiers", ti, "id"], message: "duplicate tier id" });
      tierIds.add(tier.id);
      if (tier.aisleWidth !== undefined && tier.aisleWidth < tier.seatSpacingX)
        ctx.addIssue({ code: "custom", path: ["tiers", ti, "aisleWidth"], message: "aisle must be at least one seat spacing" });
      const labels = new Set<string>();
      tier.rows.forEach((row, ri) => {
        const at = ["tiers", ti, "rows", ri];
        if (labels.has(row.label)) ctx.addIssue({ code: "custom", path: [...at, "label"], message: "duplicate row label" });
        labels.add(row.label);
        if (!(row.category in v.categories))
          ctx.addIssue({ code: "custom", path: [...at, "category"], message: `unknown category "${row.category}"` });
        row.aisles.forEach((a, ai) => {
          const prev = ai > 0 ? row.aisles[ai - 1] : 0;
          if (a < 1 || a >= row.seats)
            ctx.addIssue({ code: "custom", path: [...at, "aisles", ai], message: `aisle after seat ${a} is outside 1..${row.seats - 1}` });
          else if (a <= prev)
            ctx.addIssue({ code: "custom", path: [...at, "aisles", ai], message: "aisles must be ascending and unique" });
        });
      });
    });
    const floors = seatFloors(v);
    const wheel = new Set(v.accessibility.wheelchair);
    v.accessibility.wheelchair.forEach((id, i) => {
      const at = ["accessibility", "wheelchair", i];
      if (!floors.has(id)) ctx.addIssue({ code: "custom", path: at, message: `unknown seat "${id}"` });
      else if (!floors.get(id)) ctx.addIssue({ code: "custom", path: at, message: `"${id}" is not step-free (row above the floor)` });
    });
    v.accessibility.companion.forEach((id, i) => {
      const at = ["accessibility", "companion", i];
      if (!floors.has(id)) ctx.addIssue({ code: "custom", path: at, message: `unknown seat "${id}"` });
      else if (wheel.has(id)) ctx.addIssue({ code: "custom", path: at, message: `"${id}" is already a wheelchair space` });
    });
  })
  .transform((v) => ({
    ...v,
    tiers: v.tiers.map((t) => ({ ...t, aisleWidth: t.aisleWidth ?? t.seatSpacingX })),
  }));

export type Venue = z.infer<typeof venueSchema>;
export type SeatType = Tier["seatType"];
export type Variant = Venue["categories"][string]["variant"];
export type Tier = Venue["tiers"][number];
export type Row = Tier["rows"][number];

export class VenueError extends Error {
  constructor(
    readonly path: string,
    detail: string,
  ) {
    super(`Invalid venue at ${path}: ${detail}`);
    this.name = "VenueError";
  }
}

export function parseVenue(data: unknown): Venue {
  const res = venueSchema.safeParse(data);
  if (res.success) return res.data;
  const issue = res.error.issues[0];
  throw new VenueError(issue.path.map(String).join(".") || "(root)", issue.message);
}

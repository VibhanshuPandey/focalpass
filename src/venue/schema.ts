import { z } from "zod";

const num = z.number().finite();
const pos = num.positive();

const rowSchema = z.object({
  label: z.string().min(1),
  seats: z.number().int().positive(),
  /** Gap after seat n (1-based): [6, 16] puts aisles after seats 6 and 16. */
  aisles: z.array(z.number().int()),
  category: z.string().min(1),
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
      z.object({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/), price: num.nonnegative() }),
    ),
    tiers: z.array(tierSchema).min(1),
  })
  .superRefine((v, ctx) => {
    const tierIds = new Set<string>();
    v.tiers.forEach((tier, ti) => {
      if (tierIds.has(tier.id)) ctx.addIssue({ code: "custom", path: ["tiers", ti, "id"], message: "duplicate tier id" });
      tierIds.add(tier.id);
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
  });

export type Venue = z.infer<typeof venueSchema>;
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

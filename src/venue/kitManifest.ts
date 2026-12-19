import { z } from "zod";
import manifestJson from "../../public/models/kit/manifest.json";

/** Mirrors public/models/kit/manifest.json v1, written by plan 1's `pnpm art:build`. */
const num = z.number().finite();
const vec3 = z.tuple([num, num, num]);
const pair = z.tuple([num, num]);
const names = z.array(z.string().min(1)).min(1);
const lodMeshes = z.object({ "0": names, "1": names, "2": names });

const lodPolicy = z.object({
  heroInstances: z.number().int().positive(),
  heroFor: z.string(),
  lod1Within: num.positive(),
  units: z.string(),
  venueTriCap: z.number().int().positive(),
});

const seatCommon = {
  file: z.string().min(1),
  width: num.positive(),
  parts: names,
  lods: z.tuple([z.string(), z.string(), z.string()]),
  lodMeshes,
  tris: z.tuple([num, num, num]),
  glowMask: z.string().min(1),
  glowMaskColorSpace: z.literal("none"),
  lodPolicy,
};

const kitManifestSchema = z.object({
  version: z.literal(1),
  space: z.string(),
  standard: z.object({
    ...seatCommon,
    eye: vec3,
    rowEndOnly: z.array(z.string()),
    variants: z.object({ silver: z.string().min(1), gold: z.string().min(1) }),
  }),
  recliner: z.object({
    ...seatCommon,
    hinges: z.object({ back: vec3, footrest: vec3 }),
    /** Back angle from the seat pan, upright and reclined, degrees. */
    backDeg: pair,
    footrestReach: num.positive(),
    pose: z.object({ backRotX: pair, footrestRotX: pair, footrestSlide: vec3 }),
    eye: z.object({ upright: vec3, reclined: vec3 }),
    headPitchDeg: pair,
  }),
  hall: z.object({
    file: z.string().min(1),
    modules: names,
    mounts: z.record(z.string(), z.string()),
    carpetMaterial: z.string().min(1),
    stairRail: z.object({
      module: z.string(),
      level: z.string(),
      post: z.string(),
      postEvery: z.number().int().positive(),
      run: num.positive(),
      rise: num.positive(),
      railHeight: num.positive(),
      stepRise: num.positive(),
      stepTread: num.positive(),
    }),
  }),
});

export type KitManifest = z.infer<typeof kitManifestSchema>;
export type LodPolicy = KitManifest["standard"]["lodPolicy"];

export function parseKitManifest(data: unknown): KitManifest {
  const res = kitManifestSchema.safeParse(data);
  if (res.success) return res.data;
  const issue = res.error.issues[0];
  throw new Error(`Invalid kit manifest at ${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`);
}

export const kit: KitManifest = parseKitManifest(manifestJson);

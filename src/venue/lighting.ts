/** Hall lighting states (spec item 3), in the order a show runs. */
export const LIGHTING_STATES = ["preshow", "trailers", "film"] as const;
export type LightingState = (typeof LIGHTING_STATES)[number];

/**
 * three.js values per state. Ratios start from art/kit/vignette.py LIGHT_LEVELS (house 1 : 0.18 : 0,
 * cove 1 : 0.44 : 0.14, cloud 1 : 0.32 : 0.06, spill 0.35 : 1 : 0.7), tuned in the browser.
 * Emissive values multiply each material's own glTF emissive strength. Egress lighting (step lights,
 * rail LEDs, exit signs, row plaques) is not in this table: it stays on in every state.
 */
export type LightingValues = {
  /** hemisphere fill */
  ambient: number;
  /** house downlights, candela */
  house: number;
  coveEmissive: number;
  cloudEmissive: number;
  /** screen brightness multiplier (pre-show is an ad slide, then the picture) */
  screen: number;
  /** light thrown back from the screen onto the audience, candela */
  spill: number;
};

const TABLE: Record<LightingState, LightingValues> = {
  preshow: { ambient: 0.6, house: 400, coveEmissive: 1, cloudEmissive: 1, screen: 0.62, spill: 40 },
  trailers: { ambient: 0.22, house: 72, coveEmissive: 0.44, cloudEmissive: 0.32, screen: 1, spill: 115 },
  film: { ambient: 0.08, house: 0, coveEmissive: 0.14, cloudEmissive: 0.06, screen: 1, spill: 80 },
};

export const lightingValues = (state: LightingState): LightingValues => ({ ...TABLE[state] });

export function blendLighting(a: LightingValues, b: LightingValues, k: number): LightingValues {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof LightingValues)[]) out[key] = a[key] + (b[key] - a[key]) * k;
  return k === 0 ? { ...a } : k === 1 ? { ...b } : out;
}

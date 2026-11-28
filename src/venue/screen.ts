import type { Venue } from "./schema";

export type PictureFormat = "scope" | "flat";

/** Projection aspect ratios (spec: Scope 2.39:1, Flat 1.85:1). */
export const ASPECT: Record<PictureFormat, number> = { scope: 2.39, flat: 1.85 };

/**
 * Where the picture lands on the physical screen (constant-height masking): Scope uses the full
 * width, Flat the full height. Metres; `bottom` is the picture's lower edge above the floor.
 */
export function pictureRect(format: PictureFormat, screen: Venue["screen"]): { width: number; height: number; bottom: number } {
  const byWidth = { width: screen.width, height: screen.width / ASPECT[format] };
  const byHeight = { width: screen.height * ASPECT[format], height: screen.height };
  const r = byWidth.height <= screen.height ? byWidth : byHeight;
  return { ...r, bottom: screen.elevation + (screen.height - r.height) / 2 };
}

/** How far each side masking curtain closes in from fully open, metres. */
export function curtainTravel(format: PictureFormat, screen: Venue["screen"]): number {
  return Math.max(0, (screen.width - pictureRect(format, screen).width) / 2);
}

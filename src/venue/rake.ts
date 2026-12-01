/** The shape rowFloorY needs (a parsed tier, or the raw JSON one). */
export type RakedTier = { baseY: number; rakeStepY: number; rows: readonly { rise?: number }[] };

/**
 * Floor height of row r: the tier's baseY, then each later row adds its own `rise` (metres above the
 * row in front) or, without one, the tier's rakeStepY. Per-row rises let the rake grow toward the
 * back, as real stadium seating does, so every row keeps its view over the head in front.
 */
export function rowFloorY(tier: RakedTier, r: number): number {
  let y = tier.baseY;
  for (let i = 1; i <= r; i++) y += tier.rows[i].rise ?? tier.rakeStepY;
  return y;
}

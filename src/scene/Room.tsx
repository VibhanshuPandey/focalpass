import { useMemo } from "react";
import type { Venue } from "@/venue/schema";
import { rowFloorY } from "@/venue/rake";
import { riserGeometry } from "./geometry";

/** Floor plus a curved step under every row (so raised rows do not float). */
export function Room({ venue }: { venue: Venue }) {
  const risers = useMemo(() => {
    const out: { key: string; geometry: ReturnType<typeof riserGeometry> }[] = [];
    for (const tier of venue.tiers) {
      tier.rows.forEach((row, r) => {
        const y = rowFloorY(tier, r);
        if (y < 0.02) return;
        const radius = tier.curveRadius + r * tier.rowSpacingZ;
        const centreZ = tier.baseZ + r * tier.rowSpacingZ - radius;
        const slots = row.seats + row.aisles.length;
        const halfAngle = ((slots / 2 + 1) * tier.seatSpacingX) / radius;
        out.push({
          key: `${tier.id}-${row.label}`,
          geometry: riserGeometry(centreZ, radius - tier.rowSpacingZ / 2, radius + tier.rowSpacingZ / 2, halfAngle, y),
        });
      });
    }
    return out;
  }, [venue]);

  const depth = Math.max(...venue.tiers.map((t) => t.baseZ + t.rows.length * t.rowSpacingZ)) + 4;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, depth / 2 - 2]} receiveShadow>
        <planeGeometry args={[venue.screen.width + 14, depth + 4]} />
        <meshStandardMaterial color="#1b1f2a" />
      </mesh>
      {risers.map((r) => (
        <mesh key={r.key} geometry={r.geometry}>
          <meshStandardMaterial color="#262b38" />
        </mesh>
      ))}
    </group>
  );
}

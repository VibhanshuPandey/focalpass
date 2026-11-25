import { DoubleSide } from "three";
import type { Venue } from "@/venue/schema";

export function Screen({ venue }: { venue: Venue }) {
  const { width, height, curveRadius, elevation } = venue.screen;
  const arc = width / curveRadius;
  return (
    <group>
      <mesh position={[0, elevation + height / 2, curveRadius]}>
        <cylinderGeometry args={[curveRadius, curveRadius, height, 48, 1, true, Math.PI - arc / 2, arc]} />
        <meshBasicMaterial color="#e9edf5" side={DoubleSide} toneMapped={false} />
      </mesh>
      {/* glow on the floor in front of the screen */}
      <pointLight position={[0, elevation + height / 2, 3]} intensity={30} distance={30} color="#cdd6ff" />
    </group>
  );
}

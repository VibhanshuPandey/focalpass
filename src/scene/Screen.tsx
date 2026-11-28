import { DoubleSide } from "three";
import type { Venue } from "@/venue/schema";
import { SCREEN_BASE, SCREEN_MATERIAL } from "./HallLights";

/** Curved screen; its brightness (and the light it throws on the audience) is driven by HallLights. */
export function Screen({ venue }: { venue: Venue }) {
  const { width, height, curveRadius, elevation } = venue.screen;
  const arc = width / curveRadius;
  return (
    <mesh position={[0, elevation + height / 2, curveRadius]} name="screen">
      <cylinderGeometry args={[curveRadius, curveRadius, height, 48, 1, true, Math.PI - arc / 2, arc]} />
      <meshBasicMaterial name={SCREEN_MATERIAL} color={SCREEN_BASE} side={DoubleSide} toneMapped={false} />
    </mesh>
  );
}

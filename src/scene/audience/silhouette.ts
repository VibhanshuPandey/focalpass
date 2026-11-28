import { CylinderGeometry, SphereGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Head top above the seated eye (spec: the sightline head model). */
export const HEAD_TOP = 0.12;

/**
 * One seated moviegoer, head and shoulders, origin at the eye point, facing +z like the seats.
 * Low-poly on purpose (<= 80 triangles): a silhouette against the screen, not a character.
 */
export function silhouetteGeometry(): BufferGeometry {
  const head = new SphereGeometry(0.1, 7, 5).scale(0.9, 1.1, 1.0); // 56 tris + 24 shoulders = 80
  head.translate(0, HEAD_TOP - 0.11, -0.02);
  const shoulders = new CylinderGeometry(0.17, 0.24, 0.32, 6, 1).scale(1, 1, 0.55);
  shoulders.translate(0, -0.29, -0.05);
  const g = mergeGeometries([head, shoulders]);
  head.dispose();
  shoulders.dispose();
  return g;
}

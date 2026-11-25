import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Shape } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Cushion + backrest; local +z faces the screen, backrest at -z. */
export function seatGeometry(width: number): BufferGeometry {
  const depth = Math.min(0.55, width);
  const cushion = new BoxGeometry(width, 0.14, depth).translate(0, 0.42, 0.02);
  const back = new BoxGeometry(width, 0.6, 0.1).translate(0, 0.72, -depth / 2 + 0.05);
  const g = mergeGeometries([cushion, back]);
  cushion.dispose();
  back.dispose();
  return g;
}

/**
 * Curved riser under one row: an annular sector in the floor plane, extruded up to the row's height.
 * The arc is centred at (0, centreZ); radii are measured in the xz-plane.
 */
export function riserGeometry(centreZ: number, inner: number, outer: number, halfAngle: number, height: number): BufferGeometry {
  const steps = 32;
  const shape = new Shape();
  const pt = (r: number, a: number): [number, number] => [r * Math.sin(a), -(centreZ + r * Math.cos(a))];
  shape.moveTo(...pt(inner, -halfAngle));
  for (let i = 0; i <= steps; i++) shape.lineTo(...pt(outer, -halfAngle + (2 * halfAngle * i) / steps));
  for (let i = steps; i >= 0; i--) shape.lineTo(...pt(inner, -halfAngle + (2 * halfAngle * i) / steps));
  const g = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

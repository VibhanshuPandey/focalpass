import { Matrix4, Mesh, type BufferGeometry, type Material, type Object3D } from "three";

/** One glTF primitive of a kit node, with its transform relative to the seat / module origin. */
export type Part = { name: string; geometry: BufferGeometry; material: Material; local: Matrix4 };

/**
 * Finds each named node under root and collects its mesh primitives (the node itself and its
 * descendants, except descendants that are named parts themselves). `local` bakes every transform
 * between root and the primitive. Throws naming the first missing node.
 */
export function splitNodes(root: Object3D, names: string[]): Record<string, Part[]> {
  const wanted = new Set(names);
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const out: Record<string, Part[]> = {};
  for (const name of names) {
    const node = root.getObjectByName(name);
    if (!node) throw new Error(`kit node "${name}" not found`);
    const parts: Part[] = [];
    const visit = (o: Object3D) => {
      if (o !== node && wanted.has(o.name)) return;
      if (o instanceof Mesh) {
        const local = new Matrix4().multiplyMatrices(toRoot, o.matrixWorld);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        parts.push({ name, geometry: o.geometry as BufferGeometry, material: mats[0] as Material, local });
      }
      for (const c of o.children) visit(c);
    };
    visit(node);
    out[name] = parts;
  }
  return out;
}

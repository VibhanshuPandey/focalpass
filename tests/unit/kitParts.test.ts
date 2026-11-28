import { describe, expect, test } from "vitest";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { splitNodes } from "@/scene/kit/kitParts";

function scene() {
  const root = new Group();
  const node = new Group();
  node.name = "SM_Thing";
  node.position.set(0, 1, 0);
  const a = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  const b = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  b.position.set(0.5, 0, 0);
  node.add(a, b);
  const nested = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  nested.name = "SM_Child";
  nested.position.set(0, 0, 2);
  node.add(nested);
  const single = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  single.name = "SM_Single";
  root.add(node, single);
  return root;
}

const pos = (m: { elements: number[] }) => new Vector3(m.elements[12], m.elements[13], m.elements[14]);

describe("splitNodes", () => {
  test("collects one Part per primitive with transforms relative to the root", () => {
    const parts = splitNodes(scene(), ["SM_Thing", "SM_Child"]);
    expect(parts.SM_Thing).toHaveLength(2);
    expect(pos(parts.SM_Thing[0].local).toArray()).toEqual([0, 1, 0]);
    expect(pos(parts.SM_Thing[1].local).toArray()).toEqual([0.5, 1, 0]);
  });

  test("a named descendant is its own part, not part of its parent", () => {
    const parts = splitNodes(scene(), ["SM_Thing", "SM_Child"]);
    expect(parts.SM_Child).toHaveLength(1);
    expect(pos(parts.SM_Child[0].local).toArray()).toEqual([0, 1, 2]);
  });

  test("a node that is itself a mesh gives one part", () => {
    const parts = splitNodes(scene(), ["SM_Single"]);
    expect(parts.SM_Single).toHaveLength(1);
    expect(parts.SM_Single[0].geometry).toBeDefined();
    expect(parts.SM_Single[0].material).toBeDefined();
  });

  test("a missing node is a clear error", () => {
    expect(() => splitNodes(scene(), ["SM_Nope"])).toThrow(/SM_Nope/);
  });
});

import { useEffect, useMemo } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { CanvasTexture, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from "three";
import type { Layout, Seat } from "@/venue/layout";

/** One blue for access across the grid, the legend and 3D (Similarity). */
export const ACCESS_BLUE = "#2f6fdf";

export type MarkersApi = { counts(): { wheelchair: number; companion: number } };

/** The international symbol of access, drawn by code (white on blue), no downloaded icon. */
function symbolTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = ACCESS_BLUE;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = g.fillStyle = "#ffffff";
  g.lineWidth = 18;
  g.lineCap = "round";
  g.beginPath();
  g.arc(118, 56, 18, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(112, 88);
  g.lineTo(112, 150);
  g.lineTo(170, 150);
  g.lineTo(196, 204);
  g.moveTo(112, 112);
  g.lineTo(160, 112);
  g.stroke();
  g.beginPath();
  g.arc(116, 170, 50, Math.PI * 0.15, Math.PI * 1.55);
  g.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

type Props = { layout: Layout; onPick(seat: Seat): void; apiRef: { current: MarkersApi | null } };

/** Wheelchair spaces: a floor marker you can pick like a seat. Companion seats: a blue tag on the seat back. */
export function AccessMarkers({ layout, onPick, apiRef }: Props) {
  const wheel = useMemo(() => layout.seats.filter((s) => s.access === "wheelchair"), [layout]);
  const companion = useMemo(() => layout.seats.filter((s) => s.access === "companion"), [layout]);

  const meshes = useMemo(() => {
    const up = new Vector3(0, 1, 0);
    const place = (s: Seat, local: Matrix4) =>
      new Matrix4().compose(new Vector3(...s.position), new Quaternion().setFromAxisAngle(up, s.rotationY), new Vector3(1, 1, 1)).multiply(local);
    const floor = new InstancedMesh(
      new PlaneGeometry(0.8, 1.2).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ map: symbolTexture(), roughness: 0.8, emissive: ACCESS_BLUE, emissiveIntensity: 0.25 }),
      Math.max(1, wheel.length),
    );
    wheel.forEach((s, i) => floor.setMatrixAt(i, place(s, new Matrix4().makeTranslation(0, 0.006, -0.1))));
    floor.count = wheel.length;
    const tag = new InstancedMesh(
      new PlaneGeometry(0.12, 0.12).rotateY(Math.PI),
      new MeshStandardMaterial({ color: ACCESS_BLUE, emissive: ACCESS_BLUE, emissiveIntensity: 0.6 }),
      Math.max(1, companion.length),
    );
    companion.forEach((s, i) => tag.setMatrixAt(i, place(s, new Matrix4().makeTranslation(-0.18, 0.9, -0.3))));
    tag.count = companion.length;
    for (const m of [floor, tag]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    return { floor, tag };
  }, [wheel, companion]);

  useEffect(
    () => () => {
      for (const m of [meshes.floor, meshes.tag]) {
        m.geometry.dispose();
        const mat = m.material as MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    },
    [meshes],
  );

  useEffect(() => {
    apiRef.current = { counts: () => ({ wheelchair: meshes.floor.count, companion: meshes.tag.count }) };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, meshes]);

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || e.delta > 6) return;
    e.stopPropagation();
    const seat = wheel[e.instanceId];
    if (seat) onPick(seat);
  };

  return (
    <>
      <primitive object={meshes.floor} onClick={pick} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")} />
      <primitive object={meshes.tag} />
    </>
  );
}

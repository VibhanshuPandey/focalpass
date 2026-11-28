/* eslint-disable react-hooks/immutability -- R3F instancing: instance buffers are rewritten in useFrame by design */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Euler, FrontSide, InstancedMesh, type MeshStandardMaterial, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Layout } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import { hiddenSurfaces, layoutHall, mountSurface, type Placement, type Surface } from "@/venue/hall";
import { kit as manifest } from "@/venue/kitManifest";
import type { Kit } from "../kit/useKit";
import { bandGeometry, flightParts, shellGeometry } from "./bandGeometry";

/** instances(): placements per module (all of them, even those hidden by the cutaway). */
const HOUSE_LIGHTS: Record<string, "cove" | "cloud"> = {
  "SM_CoveStrip/M_CoveLight": "cove",
  "SM_CeilingCloud/M_CloudLight": "cloud",
};

/** Emissive strength caps: the glTF exit green (strength 8) tone-maps to white; exits must read green. */
const EMISSIVE_CAP: Record<string, number> = { M_ExitGreen: 0.7 };

export type HallApi = { instances(): Record<string, number> };

type Props = { kit: Kit; venue: Venue; layout: Layout; apiRef: { current: HallApi | null } };

function materialNamed(kit: Kit, name: string): Material {
  for (const parts of Object.values(kit.hall)) for (const p of parts) if (p.material.name === name) return p.material;
  throw new Error(`hall kit has no material ${name}`);
}

/** The room generated from the venue JSON: shell, curved steps and stairs, and every kit module instanced. */
export function Hall({ kit, venue, layout, apiRef }: Props) {
  const hall = useMemo(() => layoutHall(venue, layout), [venue, layout]);

  const surfaces = useMemo(() => {
    const carpet = materialNamed(kit, manifest.hall.carpetMaterial);
    // the kit material is double-sided; the shell must be one-sided for the cutaway to see in
    const fabric = materialNamed(kit, "M_AcousticFabric").clone();
    fabric.side = FrontSide;
    const metal = materialNamed(kit, "M_MetalDark");
    const shell = shellGeometry(venue.hall);
    const carpets: BufferGeometry[] = [shell.floor, ...hall.bands.map(bandGeometry)];
    const noses: BufferGeometry[] = [];
    for (const f of hall.flights) {
      const p = flightParts(f);
      carpets.push(p.carpet);
      noses.push(p.nosing);
    }
    // ExtrudeGeometry (bands) is non-indexed; boxes are indexed: merge needs one kind
    const flat = carpets.map((g) => (g.index ? g.toNonIndexed() : g));
    const out = [
      { key: "carpet", geometry: mergeGeometries(flat), material: carpet },
      { key: "nosing", geometry: mergeGeometries(noses), material: metal },
      { key: "walls", geometry: shell.walls, material: fabric },
    ];
    for (const g of [...carpets, ...flat, ...noses]) if (!out.some((o) => o.geometry === g)) g.dispose();
    return out;
  }, [kit, hall, venue]);

  const modules = useMemo(() => {
    const byModule = new Map<string, typeof hall.placements>();
    for (const p of hall.placements) byModule.set(p.module, [...(byModule.get(p.module) ?? []), p]);
    const meshes: { module: string; mesh: InstancedMesh; items: { matrix: Matrix4; surface: Surface }[] }[] = [];
    const q = new Quaternion();
    for (const [module, list] of byModule) {
      for (const [k, part] of (kit.hall[module] ?? []).entries()) {
        // house lights dim with the lighting state; the same emissive on step lights, rails and exits is egress and stays on
        const house = HOUSE_LIGHTS[`${module}/${part.material.name}`];
        const cap = EMISSIVE_CAP[part.material.name];
        const material = house || cap !== undefined ? part.material.clone() : part.material;
        if (house) material.userData.lighting = house;
        if (cap !== undefined && "emissiveIntensity" in material)
          (material as MeshStandardMaterial).emissiveIntensity = Math.min((material as MeshStandardMaterial).emissiveIntensity, cap);
        const mesh = new InstancedMesh(part.geometry, material, list.length);
        const items = list.map((p: Placement) => {
          q.setFromEuler(new Euler(p.rotationX, p.rotationY, p.rotationZ, "YXZ"));
          const matrix = new Matrix4().compose(new Vector3(...p.position), q, new Vector3(...p.scale)).multiply(part.local);
          return { matrix, surface: mountSurface(p, venue.hall) };
        });
        mesh.name = `hall:${module}:${k}`;
        mesh.userData.hallModule = module;
        meshes.push({ module, mesh, items });
      }
    }
    return meshes;
  }, [kit, hall, venue]);

  // Cutaway: modules on a wall or ceiling the camera is outside of are left out, so overview and
  // section views look into the room. Rewritten only when the camera crosses a wall plane.
  const cut = useRef<string | null>(null);
  useFrame(({ camera }) => {
    const hide = hiddenSurfaces([camera.position.x, camera.position.y, camera.position.z], venue.hall);
    const key = hide.join(",");
    if (key === cut.current) return;
    cut.current = key;
    for (const { mesh, items } of modules) {
      let n = 0;
      for (const it of items) if (!hide.includes(it.surface)) mesh.setMatrixAt(n++, it.matrix);
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  });
  useEffect(() => {
    cut.current = null;
  }, [modules]);

  useEffect(() => {
    apiRef.current = {
      instances: () => {
        const out: Record<string, number> = {};
        for (const { module, items } of modules) out[module] = items.length;
        return out;
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [modules, apiRef]);

  useEffect(
    () => () => {
      for (const s of surfaces) s.geometry.dispose();
    },
    [surfaces],
  );

  return (
    <group>
      {surfaces.map((s) => (
        <mesh key={s.key} geometry={s.geometry} material={s.material} />
      ))}
      {modules.map(({ mesh }) => (
        <primitive key={mesh.name} object={mesh} />
      ))}
    </group>
  );
}

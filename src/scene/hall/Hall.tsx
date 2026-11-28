/* eslint-disable react-hooks/immutability -- R3F instancing: instance buffers are rewritten in useFrame by design */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Euler,
  FrontSide,
  Frustum,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Material,
  type MeshStandardMaterial,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Layout } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import { hiddenSurfaces, layoutHall, mountSurface, type Placement, type Surface } from "@/venue/hall";
import { curtainTravel } from "@/venue/screen";
import type { ViewStore } from "@/state/view";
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

export type HallApi = { instances(): Record<string, number>; curtainTravel(): number };

type Props = { kit: Kit; venue: Venue; layout: Layout; store: ViewStore; apiRef: { current: HallApi | null } };
const CURTAIN = "SM_MaskCurtain";
const CURTAIN_SECONDS = 1.2;

function materialNamed(kit: Kit, name: string): Material {
  for (const parts of Object.values(kit.hall)) for (const p of parts) if (p.material.name === name) return p.material;
  throw new Error(`hall kit has no material ${name}`);
}

/** The room generated from the venue JSON: shell, curved steps and stairs, and every kit module instanced. */
export function Hall({ kit, venue, layout, store, apiRef }: Props) {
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
    const meshes: {
      module: string;
      mesh: InstancedMesh;
      items: { matrix: Matrix4; base: Matrix4; side: number; surface: Surface; sphere: Sphere; radius: number; centre: Vector3 }[];
    }[] = [];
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
        mesh.frustumCulled = false; // culled per placement below
        if (!part.geometry.boundingSphere) part.geometry.computeBoundingSphere();
        const local = part.geometry.boundingSphere!;
        const items = list.map((p: Placement) => {
          q.setFromEuler(new Euler(p.rotationX, p.rotationY, p.rotationZ, "YXZ"));
          const matrix = new Matrix4().compose(new Vector3(...p.position), q, new Vector3(...p.scale)).multiply(part.local);
          const centre = local.center.clone().applyMatrix4(matrix);
          const radius = local.radius * matrix.getMaxScaleOnAxis();
          const sphere = new Sphere(centre.clone(), radius);
          return { matrix, base: matrix.clone(), side: Math.sign(p.position[0]), surface: mountSurface(p, venue.hall), sphere, radius, centre };
        });
        mesh.name = `hall:${module}:${k}`;
        mesh.userData.hallModule = module;
        meshes.push({ module, mesh, items });
      }
    }
    return meshes;
  }, [kit, hall, venue]);

  // Each frame the camera has moved: drop placements outside the view frustum (phone triangle budget)
  // and, as a cutaway, those on a wall or ceiling the camera is outside of, so overview and section
  // views look into the room.
  const last = useRef<Matrix4 | null>(null);
  // masking curtains close in for Flat (1.2 s eased, from wherever they are)
  const curtain = useRef({ from: curtainTravel(store.getState().format, venue.screen), to: curtainTravel(store.getState().format, venue.screen), start: -1, shown: -1 });
  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (s.format === prev.format) return;
        const c = curtain.current;
        c.from = c.shown < 0 ? c.to : c.shown;
        c.to = curtainTravel(s.format, venue.screen);
        c.start = performance.now() / 1000;
      }),
    [store, venue.screen],
  );
  const frustum = useMemo(() => new Frustum(), []);
  const viewProj = useMemo(() => new Matrix4(), []);
  useFrame(({ camera }) => {
    const c = curtain.current;
    const k = c.start < 0 ? 1 : Math.min(1, (performance.now() / 1000 - c.start) / CURTAIN_SECONDS);
    const travel = c.from + (c.to - c.from) * k * k * (3 - 2 * k);
    if (travel !== c.shown) {
      c.shown = travel;
      for (const { module, items } of modules) {
        if (module !== CURTAIN) continue;
        for (const it of items) {
          it.matrix.copy(it.base).premultiply(new Matrix4().makeTranslation(-it.side * travel, 0, 0));
          it.sphere.center.copy(it.centre).x -= it.side * travel;
        }
      }
      last.current = null;
    }
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (last.current && last.current.equals(viewProj)) return;
    last.current = viewProj.clone();
    frustum.setFromProjectionMatrix(viewProj);
    const hide = hiddenSurfaces([camera.position.x, camera.position.y, camera.position.z], venue.hall);
    for (const { mesh, items } of modules) {
      let n = 0;
      for (const it of items) if (!hide.includes(it.surface) && frustum.intersectsSphere(it.sphere)) mesh.setMatrixAt(n++, it.matrix);
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  useEffect(() => {
    last.current = null;
  }, [modules]);

  useEffect(() => {
    apiRef.current = {
      instances: () => {
        const out: Record<string, number> = {};
        for (const { module, items } of modules) out[module] = items.length;
        return out;
      },
      curtainTravel: () => Math.max(0, curtain.current.shown),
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

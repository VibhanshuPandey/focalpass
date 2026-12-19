/* eslint-disable react-hooks/immutability -- R3F instancing: instance buffers are written in useFrame by design */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BufferGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
  type Material,
  type MeshStandardMaterial,
  type Texture,
} from "three";
import { useStore } from "zustand";
import type { Layout, Seat } from "@/venue/layout";
import type { SeatType } from "@/venue/schema";
import { kit as manifest } from "@/venue/kitManifest";
import { assignLods, type Lod } from "@/venue/lod";
import { reclinePose, type Mat4 } from "@/venue/recline";
import type { ViewStore } from "@/state/view";
import type { Occupancy, SeatStatus } from "@/state/occupancy";
import type { Kit } from "../kit/useKit";
import type { Part } from "../kit/kitParts";
import { patchSeatMaterial } from "./seatMaterial";

/** Status glow colours (spec): available soft white, selected accent, sold dark. */
export const STATUS_COLOURS = { available: "#f2efe6", selected: "#ffb347", sold: "#16181d" } as const;
const GLOW_STRENGTH = { available: 0.35, selected: 1.6, sold: 1 } as const;
/** M_FabricGold / M_FabricSilver base colours (art/kit/materials.py), linear. */
const GOLD_RATIO = new Color(0.18 / 0.1, 0.07 / 0.12, 0.12 / 0.15);
const RECLINE_SECONDS = 1.2;
const LOD_MOVE = 0.5;
const DRAG_PX = 6;

type Role = "fixed" | "back" | "footrest" | "linkage";
type Poses = Record<Exclude<Role, "fixed">, Matrix4>;
type Rec = {
  mesh: InstancedMesh;
  type: SeatType;
  tierId: string;
  level: Lod;
  part: string;
  primary: boolean;
  rowEndOnly: boolean;
  role: Role;
  local: Matrix4;
  seatOf: Int32Array;
  slotOf: Int32Array;
  variant: InstancedBufferAttribute;
  status: InstancedBufferAttribute;
};

export type SeatFieldApi = {
  instancesTotal(): number;
  heroInstances(): number;
  /** the glow actually written for the seat: available, sold, or the selected accent */
  statusOf(id: string): SeatStatus | "selected" | null;
  backDeg(id: string): number | null;
  hitAt(x: number, y: number): { seatId: string; part: string } | null;
  /** Screen point on the front face (local +z) of a drawn part of a seat, for picking tests. */
  partScreen(id: string, part: RegExp): { x: number; y: number } | null;
};

type Props = {
  kit: Kit;
  layout: Layout;
  store: ViewStore;
  occupancy: Occupancy;
  onPick(seat: Seat): void;
  apiRef: { current: SeatFieldApi | null };
};

const roleOf = (part: string): Role =>
  /_(Back|Glow)/.test(part) ? "back" : /_Footrest/.test(part) ? "footrest" : /_Linkage/.test(part) ? "linkage" : "fixed";

const toM4 = (m: Mat4) => new Matrix4().fromArray(m);

/** Rigid move of each recliner part at recline t, relative to its rest pose (a turn about its hinge, plus the slide). */
function deltaPose(t: number): Poses {
  const rest = reclinePose(0);
  const now = reclinePose(t);
  const d = (k: "back" | "footrest" | "linkage") => toM4(now[k]).multiply(toM4(rest[k]).invert());
  return { back: d("back"), footrest: d("footrest"), linkage: d("linkage") };
}

function shareGeometry(src: BufferGeometry, capacity: number) {
  const g = new BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) g.setAttribute(name, attr);
  if (src.index) g.setIndex(src.index);
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  const variant = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  const status = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  g.setAttribute("instanceVariant", variant);
  g.setAttribute("instanceStatus", status);
  return { geometry: g, variant, status };
}

/** Seats drawn from the Blender kit: one InstancedMesh per (tier, LOD, part primitive). */
export function SeatField({ kit, layout, store, occupancy, onPick, apiRef }: Props) {
  const seatId = useStore(store, (s) => s.seatId);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const seats = layout.seats;

  const recs = useMemo(() => {
    const out: Rec[] = [];
    const tiers = [...new Set(seats.map((s) => s.tierId))];
    for (const tierId of tiers) {
      const tierSeats = seats.filter((s) => s.tierId === tierId);
      const type = tierSeats[0].seatType;
      const seatKit = kit[type];
      const m = manifest[type];
      const rowEnd = type === "standard" ? manifest.standard.rowEndOnly : [];
      for (const level of [0, 1, 2] as Lod[]) {
        const names = m.lodMeshes[String(level) as "0" | "1" | "2"];
        const primaryName = names.find((n) => !rowEnd.some((r) => n.startsWith(r)));
        for (const part of names) {
          const parts: Part[] = seatKit.lod[level][part] ?? [];
          parts.forEach((p, k) => {
            const cap = tierSeats.length;
            const { geometry, variant, status } = shareGeometry(p.geometry, cap);
            const material: Material = patchSeatMaterial(p.material, {
              goldMap: level > 0 && type === "standard" ? kit.standard.goldMap : undefined,
              glowMask: level > 0 ? seatKit.glowMask : undefined,
              goldRatio: level === 0 && p.material.name === "M_FabricSilver" ? GOLD_RATIO : undefined,
              glowAll: level === 0 && p.material.name === "M_Glow",
            });
            const mesh = new InstancedMesh(geometry, material, cap);
            mesh.count = 0;
            mesh.visible = false;
            mesh.name = `${tierId}:${part}:${k}`;
            mesh.userData.seatTier = tierId;
            out.push({
              mesh,
              type,
              tierId,
              level,
              part,
              primary: part === primaryName && k === 0,
              rowEndOnly: rowEnd.some((r) => part.startsWith(r)),
              role: type === "recliner" ? roleOf(part) : "fixed",
              local: p.local.clone(),
              seatOf: new Int32Array(cap).fill(-1),
              slotOf: new Int32Array(seats.length).fill(-1),
              variant,
              status,
            });
          });
        }
      }
    }
    return out;
  }, [kit, seats]);

  // Compile every seat shader up front: a hero or LOD mesh first shown mid-flight must not stall a frame.
  useEffect(() => {
    const hidden = recs.filter((r) => !r.mesh.visible);
    for (const r of hidden) r.mesh.visible = true;
    gl.compile(scene, camera);
    for (const r of hidden) r.mesh.visible = r.mesh.count > 0;
    const seen = new Set<Texture>();
    for (const r of recs) {
      const m = r.mesh.material as MeshStandardMaterial;
      for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap, m.emissiveMap]) if (t) seen.add(t);
    }
    for (const t of [kit.standard.goldMap, kit.standard.glowMask, kit.recliner.glowMask]) seen.add(t);
    for (const t of seen) gl.initTexture(t);
  }, [recs, gl, scene, camera, kit]);

  useEffect(
    () => () => {
      for (const r of recs) {
        r.mesh.geometry.dispose();
        (r.mesh.material as Material).dispose();
      }
    },
    [recs],
  );

  const seatMatrix = useMemo(() => {
    const up = new Vector3(0, 1, 0);
    const one = new Vector3(1, 1, 1);
    return seats.map((s) => new Matrix4().compose(new Vector3(...s.position), new Quaternion().setFromAxisAngle(up, s.rotationY), one));
  }, [seats]);

  const state = useRef({
    lods: new Uint8Array(seats.length).fill(255) as Uint8Array<ArrayBufferLike>,
    eye: new Vector3(Infinity, 0, 0),
    selected: undefined as string | undefined,
    dirty: true,
    statusNames: [] as SeatStatus[],
    rendered: [] as (SeatStatus | "selected")[],
    shown: 0,
    from: 0,
    to: 0,
    start: 0,
    /** wall time (s) of the last recline change in the store, so slow frames do not stretch the 1.2 s move */
    changedAt: 0,
  });

  const tmp = useMemo(() => new Matrix4(), []);
  const colour = useMemo(() => new Color(), []);

  /** One seat's instance matrix in a record (the recline pose applies only to the selected seat). */
  const writeMatrix = (r: Rec, gi: number, slot: number, poses: Poses | null) => {
    tmp.copy(seatMatrix[gi]);
    if (r.role !== "fixed" && poses) tmp.multiply(poses[r.role]);
    tmp.multiply(r.local);
    r.mesh.setMatrixAt(slot, tmp);
  };

  const rebuild = (selectedId: string | undefined) => {
    const st = state.current;
    const selIdx = selectedId ? seats.findIndex((s) => s.id === selectedId) : -1;
    const poses = st.shown > 0 ? deltaPose(st.shown) : null;
    st.statusNames = seats.map((s) => occupancy.seats[s.id] ?? "available");
    for (const r of recs) {
      r.slotOf.fill(-1);
      let n = 0;
      seats.forEach((s, gi) => {
        if (s.tierId !== r.tierId || st.lods[gi] !== r.level) return;
        if (r.rowEndOnly && !s.blockEnd) return;
        if (s.access === "wheelchair") return; // a wheelchair space has no seat
        const slot = n++;
        r.seatOf[slot] = gi;
        r.slotOf[gi] = slot;
        writeMatrix(r, gi, slot, gi === selIdx ? poses : null);
        r.variant.setX(slot, s.variant === "gold" ? 1 : 0);
        // a previewed sold seat keeps its dark glow: seat view is a preview, not a booking
        const key = gi === selIdx && st.statusNames[gi] !== "sold" ? "selected" : st.statusNames[gi];
        st.rendered[gi] = key;
        colour.set(STATUS_COLOURS[key]).multiplyScalar(GLOW_STRENGTH[key]);
        r.status.setXYZ(slot, colour.r, colour.g, colour.b);
      });
      r.mesh.count = n;
      r.mesh.visible = n > 0;
      r.mesh.instanceMatrix.needsUpdate = true;
      r.variant.needsUpdate = true;
      r.status.needsUpdate = true;
      r.mesh.computeBoundingSphere();
    }
  };

  const writeSelectedPose = (selectedId: string) => {
    const gi = seats.findIndex((s) => s.id === selectedId);
    if (gi < 0) return;
    const poses = deltaPose(state.current.shown);
    for (const r of recs) {
      if (r.role === "fixed" || r.slotOf[gi] < 0) continue;
      writeMatrix(r, gi, r.slotOf[gi], poses);
      r.mesh.instanceMatrix.needsUpdate = true;
      r.mesh.computeBoundingSphere();
    }
  };

  useFrame((frame) => {
    const st = state.current;
    const s = store.getState();
    const selected = s.mode === "seat" ? s.seatId : undefined;
    const selSeat = selected ? seats.find((x) => x.id === selected) : undefined;
    const target = selSeat?.seatType === "recliner" ? s.recline : 0;
    const now = performance.now() / 1000;

    const selectionChanged = selected !== st.selected;
    if (selectionChanged) {
      st.shown = target;
      st.from = st.to = target;
    } else if (target !== st.to) {
      st.from = st.shown;
      st.to = target;
      st.start = Math.min(now, st.changedAt || now);
    }
    let posed = false;
    if (!selectionChanged && st.shown !== st.to) {
      const k = Math.min(1, (now - st.start) / RECLINE_SECONDS);
      const ease = k * k * (3 - 2 * k);
      st.shown = k >= 1 ? st.to : st.from + (st.to - st.from) * ease;
      posed = true;
    }

    const eye = frame.camera.position;
    if (selectionChanged || st.dirty || eye.distanceTo(st.eye) > LOD_MOVE) {
      st.eye.copy(eye);
      st.selected = selected;
      st.dirty = false;
      st.lods = assignLods(seats, [eye.x, eye.y, eye.z], manifest.standard.lodPolicy, selected);
      rebuild(selected);
    } else if (posed && selected) {
      writeSelectedPose(selected);
    }
  });

  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (s.recline !== prev.recline) state.current.changedAt = performance.now() / 1000;
      }),
    [store],
  );

  // a new selection or occupancy re-colours on the next frame even if the camera has not moved
  useEffect(() => {
    state.current.dirty = true;
  }, [seatId, occupancy, recs]);

  useEffect(() => {
    const raycaster = new Raycaster();
    apiRef.current = {
      instancesTotal: () => recs.filter((r) => r.primary).reduce((n, r) => n + r.mesh.count, 0),
      heroInstances: () => recs.filter((r) => r.primary && r.level === 0).reduce((n, r) => n + r.mesh.count, 0),
      statusOf: (id) => {
        const gi = seats.findIndex((s) => s.id === id);
        return gi < 0 ? null : (state.current.rendered[gi] ?? null);
      },
      backDeg: (id) => {
        const gi = seats.findIndex((s) => s.id === id);
        if (gi < 0) return null;
        const r = recs.find((x) => x.role === "back" && x.part.includes("_Back") && x.slotOf[gi] >= 0);
        if (!r) return null;
        const m = new Matrix4();
        r.mesh.getMatrixAt(r.slotOf[gi], m);
        const d = seatMatrix[gi].clone().invert().multiply(m).multiply(r.local.clone().invert());
        const e = d.elements;
        return (Math.atan2(e[6], e[5]) * 180) / Math.PI;
      },
      partScreen: (id, part) => {
        const gi = seats.findIndex((s) => s.id === id);
        const r = recs.find((x) => gi >= 0 && part.test(x.part) && x.slotOf[gi] >= 0);
        if (!r) return null;
        const g = r.mesh.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox!;
        const m = new Matrix4();
        r.mesh.getMatrixAt(r.slotOf[gi], m);
        const p = new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z - 0.005).applyMatrix4(m).project(camera);
        const rect = gl.domElement.getBoundingClientRect();
        return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
      },
      hitAt: (x, y) => {
        const rect = gl.domElement.getBoundingClientRect();
        const ndc = new Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(
          recs.filter((r) => r.mesh.visible).map((r) => r.mesh),
          false,
        );
        const h = hits.find((i) => i.instanceId !== undefined);
        if (!h || h.instanceId === undefined) return null;
        const r = recs.find((q) => q.mesh === h.object);
        if (!r) return null;
        return { seatId: seats[r.seatOf[h.instanceId]].id, part: r.part };
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [recs, seats, seatMatrix, apiRef, camera, gl]);

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined) return;
    // a drag (orbit or look-around) that ends over a seat must not pick it
    if (e.delta > DRAG_PX) return;
    const r = recs.find((q) => q.mesh === e.object);
    if (!r) return;
    const gi = r.seatOf[e.instanceId];
    if (gi < 0) return;
    e.stopPropagation();
    onPick(seats[gi]);
  };

  return (
    <group>
      {recs.map((r) => (
        <primitive
          key={r.mesh.name}
          object={r.mesh}
          onClick={pick}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "")}
        />
      ))}
    </group>
  );
}

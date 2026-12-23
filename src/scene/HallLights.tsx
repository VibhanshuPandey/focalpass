import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, MeshBasicMaterial, MeshStandardMaterial, Object3D, type HemisphereLight, type PointLight, type SpotLight } from "three";
import { useStore } from "zustand";
import type { Venue } from "@/venue/schema";
import { blendLighting, lightingValues, type LightingState, type LightingValues } from "@/venue/lighting";
import type { ViewStore } from "@/state/view";

export const SCREEN_MATERIAL = "fp:screen";
/** White: the picture keeps its own colours; HallLights scales it per lighting state. */
export const SCREEN_BASE = new Color("#ffffff");
const SECONDS = 1.2;

export type LightingApi = { state(): { state: LightingState; settled: boolean } };

/**
 * At most 4 real lights (phones): hemisphere fill, two house downlights, the screen spill. Coves and
 * clouds are emissive only (materials tagged userData.lighting = "cove" / "cloud"); egress emissives
 * are untouched. Changes blend over 1.2 s.
 */
export function HallLights({ venue, store, apiRef }: { venue: Venue; store: ViewStore; apiRef: { current: LightingApi | null } }) {
  const state = useStore(store, (s) => s.lighting);
  const exposure = useStore(store, (s) => s.exposure);
  const scene = useThree((s) => s.scene);
  const ev = useRef({ from: exposure, to: exposure, start: -1, shown: exposure });
  const hemi = useRef<HemisphereLight>(null);
  const houseA = useRef<SpotLight>(null);
  const houseB = useRef<SpotLight>(null);
  const spill = useRef<PointLight>(null);
  const anim = useRef({ from: lightingValues(state), to: lightingValues(state), start: -1, shown: lightingValues(state), state, settled: false, applied: false });

  // first-frame values; useFrame drives them from then on
  const v = useMemo(() => lightingValues(store.getState().lighting), [store]);
  const depth = venue.hall.backZ;
  const targets = useMemo(() => {
    const a = new Object3D();
    a.position.set(0, 0, depth * 0.45);
    const b = new Object3D();
    b.position.set(0, 3, depth * 0.85);
    return [a, b];
  }, [depth]);

  useEffect(() => {
    const a = anim.current;
    if (a.state === state) return;
    a.from = { ...a.shown };
    a.to = lightingValues(state);
    a.start = performance.now() / 1000;
    a.state = state;
    a.settled = false;
  }, [state]);

  useEffect(() => {
    const e = ev.current;
    if (e.to === exposure) return;
    e.from = e.shown;
    e.to = exposure;
    e.start = performance.now() / 1000;
  }, [exposure]);

  const apply = (v: LightingValues) => {
    if (hemi.current) hemi.current.intensity = v.ambient;
    if (houseA.current) houseA.current.intensity = v.house;
    if (houseB.current) houseB.current.intensity = v.house;
    if (spill.current) spill.current.intensity = v.spill;
    let found = 0;
    scene.traverse((o) => {
      const mats = (o as { material?: unknown }).material;
      for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
        if (m instanceof MeshBasicMaterial && m.name === SCREEN_MATERIAL) {
          m.color.copy(SCREEN_BASE).multiplyScalar(v.screen);
          found++;
        } else if (m instanceof MeshStandardMaterial && m.userData.lighting) {
          const base = (m.userData.baseEmissive as number | undefined) ?? (m.userData.baseEmissive = m.emissiveIntensity);
          m.emissiveIntensity = base * (m.userData.lighting === "cove" ? v.coveEmissive : v.cloudEmissive);
          found++;
        }
      }
    });
    return found;
  };

  // exposure eases with the same 1.2 s as the lights (the screen material is not tone-mapped: only the hall changes)
  useFrame(({ gl }) => {
    const e = ev.current;
    if (e.shown === e.to && gl.toneMappingExposure === e.to) return; // settled: nothing to ease
    const k = e.start < 0 ? 1 : Math.min(1, (performance.now() / 1000 - e.start) / SECONDS);
    e.shown = e.from + (e.to - e.from) * k * k * (3 - 2 * k);
    if (gl.toneMappingExposure !== e.shown) gl.toneMappingExposure = e.shown;
  });

  useFrame(() => {
    const a = anim.current;
    if (a.settled && a.applied) return;
    const now = performance.now() / 1000;
    const k = a.start < 0 ? 1 : Math.min(1, (now - a.start) / SECONDS);
    const ease = k * k * (3 - 2 * k);
    a.shown = blendLighting(a.from, a.to, ease);
    const found = apply(a.shown);
    // keep re-applying until the hall (loaded later) has its tagged materials
    a.applied = found > 1;
    a.settled = k >= 1;
  });

  useEffect(() => {
    // a hall that mounts later must pick up the current values
    anim.current.applied = false;
  });

  useEffect(() => {
    apiRef.current = { state: () => ({ state: anim.current.state, settled: anim.current.settled }) };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  const H = venue.hall.height;
  return (
    <>
      <hemisphereLight ref={hemi} args={["#ffe2c4", "#1a1d24", v.ambient]} />
      <primitive object={targets[0]} />
      <primitive object={targets[1]} />
      <spotLight ref={houseA} position={[0, H - 0.5, depth * 0.45]} angle={1.1} penumbra={0.7} intensity={v.house} color="#ffd2a0" target={targets[0]} />
      <spotLight ref={houseB} position={[0, H - 0.5, depth * 0.85]} angle={1.0} penumbra={0.7} intensity={v.house} color="#ffd2a0" target={targets[1]} />
      <pointLight ref={spill} position={[0, venue.screen.elevation + venue.screen.height / 2, 2.5]} intensity={v.spill} color="#b9c7ff" />
    </>
  );
}

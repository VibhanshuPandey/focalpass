"use client";

import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { InstancedMesh, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { CameraControls } from "@react-three/drei";
import { useStore } from "zustand";
import type { Layout, Seat } from "@/venue/layout";
import type { Venue } from "@/venue/schema";
import { overviewPose, seatPose, sectionPose, type CameraPose } from "@/venue/camera";
import { hallInterior } from "@/venue/bounds";
import type { ScreenPicture, ViewStore } from "@/state/view";
import type { Occupancy } from "@/state/occupancy";
import { CameraRig, lastFly, lastScript } from "./CameraRig";
import { beamRide } from "@/venue/beamRide";
import { OPENING_SEAT } from "@/opening/timeline";
import { DevTools } from "./DevTools";
import { Room } from "./Room";
import { Screen } from "./Screen";
import { SeatInstances } from "./SeatInstances";
import { useKit, type Kit } from "./kit/useKit";
import { SeatField, type SeatFieldApi } from "./seats/SeatField";
import { Hall, type HallApi } from "./hall/Hall";
import { HallLights, type LightingApi } from "./HallLights";
import type { ScreenApi } from "./Screen";
import { Audience, type AudienceApi } from "./audience/Audience";
import { AccessMarkers, type MarkersApi } from "./AccessMarkers";
import { PortBeam } from "./PortBeam";

type Props = {
  venue: Venue;
  layout: Layout;
  store: ViewStore;
  occupancy: Occupancy;
  className?: string;
  onFail?: () => void;
  /** Fires once, after the kit (or its fallback) and the screen picture are in and a frame has been drawn. */
  onReady?: () => void;
  /** Stop drawing (the view is covered). */
  paused?: boolean;
  /** "scroll": one finger always scrolls the page and two fingers look around in seat view (the home page). */
  touch?: "default" | "scroll";
};
type SceneProps = Omit<Props, "className" | "onFail" | "paused">;
type Refs = {
  kitRef: { current: Kit | null };
  seatApi: { current: SeatFieldApi | null };
  hallApi: { current: HallApi | null };
  lightApi: { current: LightingApi | null };
  screenApi: { current: ScreenApi | null };
  audienceApi: { current: AudienceApi | null };
  markersApi: { current: MarkersApi | null };
};

/** Kit failed to load (404, decoder error): show the phase-1 seats and room instead. */
class KitBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("FocalPass: kit failed to load, using the simple seats", e);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Catches renderer failures (no context, lost driver) so the page can fall back to the 2D grid. */
class SceneBoundary extends Component<{ onFail?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail?.();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function VenueScene(props: Props) {
  return (
    <SceneBoundary onFail={props.onFail}>
      <VenueCanvas {...props} />
    </SceneBoundary>
  );
}

function VenueCanvas({ venue, layout, store, occupancy, className, onFail, onReady, paused = false, touch = "default" }: Props) {
  const mode = useStore(store, (s) => s.mode);
  return (
    // data-touch drives touch-action in globals.css: one-finger swipes scroll the page except in seat view.
    <div className={className} data-testid="venue-canvas" data-touch={mode === "seat" && touch === "default" ? "look" : "scroll"}>
      <Canvas
        dpr={[1, 2]}
        frameloop={paused ? "never" : "always"}
        camera={{ fov: 50, near: 0.05, far: 400 }}
        gl={{ antialias: true }}
        onCreated={({ gl }) =>
          // a lost context (phone GPU reset, memory pressure) falls back to the 2D grid
          gl.domElement.addEventListener(
            "webglcontextlost",
            (e) => {
              e.preventDefault();
              onFail?.();
            },
            { once: true },
          )
        }
      >
        <color attach="background" args={["#0b0d12"]} />
        <Scene venue={venue} layout={layout} store={store} occupancy={occupancy} onReady={onReady} touch={touch} />
        <DevTools />
      </Canvas>
    </div>
  );
}

function Scene({ venue, layout, store, occupancy, onReady, touch = "default" }: SceneProps) {
  const mode = useStore(store, (s) => s.mode);
  const script = useStore(store, (s) => s.script);
  const cut = useStore(store, (s) => s.cut);
  const recline = useStore(store, (s) => s.recline);
  const sectionId = useStore(store, (s) => s.sectionId);
  const seatId = useStore(store, (s) => s.seatId);
  const size = useThree((s) => s.size);
  const aspect = useStableAspect(size.width / Math.max(1, size.height));
  const bounds = useMemo(() => hallInterior(venue), [venue]);

  const seatsByTier = useMemo(() => {
    const m = new Map<string, Seat[]>();
    for (const s of layout.seats) m.set(s.tierId, [...(m.get(s.tierId) ?? []), s]);
    return m;
  }, [layout]);

  // Seat view does not depend on the screen shape, so a resize never turns your head back.
  const seatView = useMemo(() => {
    const seat = mode === "seat" && seatId ? layout.seats.find((s) => s.id === seatId) : undefined;
    return seat ? seatPose(seat, venue, recline) : undefined;
  }, [mode, seatId, layout, venue, recline]);

  const framed: CameraPose = useMemo(() => {
    if (mode !== "overview" && sectionId) {
      const sec = layout.sections.find((s) => s.id === sectionId);
      if (sec) return sectionPose(sec, layout, aspect, venue);
    }
    return overviewPose(venue, layout, aspect);
  }, [mode, sectionId, layout, venue, aspect]);
  const pose = seatView ?? framed;

  const onPick = (seat: Seat) => {
    const st = store.getState();
    if (st.mode === "overview") st.selectSection(seat.sectionId);
    else st.selectSeat(seat.id);
  };

  const kitRef = useRef<Kit | null>(null);
  const seatApi = useRef<SeatFieldApi | null>(null);
  const hallApi = useRef<HallApi | null>(null);
  const lightApi = useRef<LightingApi | null>(null);
  const screenApi = useRef<ScreenApi | null>(null);
  const audienceApi = useRef<AudienceApi | null>(null);
  const markersApi = useRef<MarkersApi | null>(null);
  const simple = (
    <>
      <Room venue={venue} />
      {venue.tiers.map((tier) => (
        <SeatInstances
          key={tier.id}
          venue={venue}
          tier={tier}
          seats={seatsByTier.get(tier.id) ?? []}
          mode={mode}
          sectionId={sectionId}
          seatId={seatId}
          onPick={onPick}
        />
      ))}
    </>
  );

  return (
    <>
      <Screen venue={venue} store={store} apiRef={screenApi} />
      <HallLights venue={venue} store={store} apiRef={lightApi} />
      <KitBoundary fallback={<>{simple}<ReadySignal screenApi={screenApi} onReady={onReady} /></>}>
        <Suspense fallback={simple}>
          <KitVenue kitRef={kitRef}>
            {(kit) => (
              <>
                <Hall kit={kit} venue={venue} layout={layout} store={store} apiRef={hallApi} />
                <AccessMarkers layout={layout} onPick={onPick} apiRef={markersApi} />
                <Audience layout={layout} occupancy={occupancy} store={store} apiRef={audienceApi} />
                <SeatField kit={kit} layout={layout} store={store} occupancy={occupancy} onPick={onPick} apiRef={seatApi} />
                <ReadySignal screenApi={screenApi} onReady={onReady} />
              </>
            )}
          </KitVenue>
        </Suspense>
      </KitBoundary>
      <PortBeam venue={venue} script={script} />
      <CameraRig pose={pose} lookAround={mode === "seat"} script={script} cut={cut} bounds={bounds} touch={touch} />
      <TestHooks venue={venue} layout={layout} store={store} occupancy={occupancy} kitRef={kitRef} seatApi={seatApi} hallApi={hallApi} lightApi={lightApi} screenApi={screenApi} audienceApi={audienceApi} markersApi={markersApi} />
    </>
  );
}

/** Renders once the kit has loaded (suspends until then). */
/** Calls onReady once the screen picture is in and this (kit or fallback) tree has drawn a frame. */
function ReadySignal({ screenApi, onReady }: { screenApi: { current: ScreenApi | null }; onReady?: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    if (done.current || !onReady || !screenApi.current?.loaded()) return;
    done.current = true;
    onReady();
  });
  return null;
}

function KitVenue({ kitRef, children }: { kitRef: { current: Kit | null }; children: (kit: Kit) => ReactNode }) {
  const kit = useKit();
  useEffect(() => {
    kitRef.current = kit;
    return () => {
      kitRef.current = null;
    };
  }, [kit, kitRef]);
  return <>{children(kit)}</>;
}

/**
 * Aspect used for framing. Small changes (a phone's URL bar showing or hiding, a scrollbar) keep the
 * current framing; only a real change such as rotating the phone (more than 20%) re-frames.
 */
function useStableAspect(aspect: number): number {
  const [stable, setStable] = useState(aspect > 0 ? aspect : 1);
  if (aspect > 0 && Math.abs(Math.log(aspect / stable)) > 0.2) setStable(aspect);
  return stable;
}

const hooksOn = process.env.NEXT_PUBLIC_TEST_HOOKS === "1" || process.env.NODE_ENV === "development";

function TestHooks({ venue, layout, store, kitRef, seatApi, hallApi, lightApi, screenApi, audienceApi, markersApi }: SceneProps & Refs) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as CameraControls | null;
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  useEffect(() => {
    if (!hooksOn) return;
    const dirOf = (p: CameraPose): [number, number, number] => {
      const v = new Vector3(p.target[0] - p.position[0], p.target[1] - p.position[1], p.target[2] - p.position[2]).normalize();
      return [v.x, v.y, v.z];
    };
    const w = window as unknown as { __focalpass?: unknown };
    w.__focalpass = {
      ready: true,
      view: () => {
        const { mode, sectionId, seatId } = store.getState();
        return { mode, sectionId, seatId };
      },
      selectSeat: (id: string) => store.getState().selectSeat(id),
      selectSection: (id: string) => store.getState().selectSection(id),
      showOverview: (cut?: boolean) => store.getState().showOverview(cut),
      back: () => store.getState().back(),
      camera: () => {
        const d = camera.getWorldDirection(new Vector3());
        return { position: camera.position.toArray(), direction: [d.x, d.y, d.z], fov: camera.fov };
      },
      seatPose: (id: string) => {
        const seat = layout.seats.find((s) => s.id === id);
        if (!seat) throw new Error("unknown seat " + id);
        const st = store.getState();
        const p = seatPose(seat, venue, st.mode === "seat" && st.seatId === id ? st.recline : 0);
        return { position: p.position, direction: dirOf(p), fov: p.fov };
      },
      seatScreen: (id: string, local: [number, number, number] = [0, 0.45, 0]) => {
        const seat = layout.seats.find((s) => s.id === id);
        if (!seat) throw new Error("unknown seat " + id);
        const m = new Matrix4().compose(
          new Vector3(...seat.position),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), seat.rotationY),
          new Vector3(1, 1, 1),
        );
        const p = new Vector3(...local).applyMatrix4(m).project(camera);
        const rect = gl.domElement.getBoundingClientRect();
        return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
      },
      sectionPose: (id: string) => {
        const sec = layout.sections.find((s) => s.id === id);
        if (!sec) throw new Error("unknown section " + id);
        const p = sectionPose(sec, layout, size.width / Math.max(1, size.height), venue);
        return { position: p.position, direction: dirOf(p), fov: p.fov };
      },
      kit: () => {
        const k = kitRef.current;
        if (!k) return null;
        return {
          standard: Object.keys(k.standard.lod).length,
          recliner: Object.keys(k.recliner.lod).length,
          hallModules: Object.keys(k.hall).length,
        };
      },
      setLighting: (s: "preshow" | "trailers" | "film") => store.getState().setLighting(s),
      frame: () => gl.info.render.frame,
      playOpening: (delayMs: number) => {
        const seat = layout.seats.find((s) => s.id === OPENING_SEAT);
        if (seat) store.getState().playScript(beamRide(venue, seat), performance.now() + delayMs);
      },
      endOpening: () => store.getState().endScript(OPENING_SEAT),
      script: () => ({ ...lastScript.current, active: !!store.getState().script }),
      setPicture: (p: ScreenPicture) => store.getState().setPicture(p),
      picture: () => screenApi.current?.picture() ?? null,
      setFormat: (f: "scope" | "flat") => store.getState().setFormat(f),
      format: () => screenApi.current?.format() ?? null,
      curtainTravel: () => hallApi.current?.curtainTravel() ?? null,
      markers: () => markersApi.current?.counts() ?? null,
      setAudience: (on: boolean) => store.getState().setAudience(on),
      audienceInstances: () => audienceApi.current?.instances() ?? null,
      nearestSilhouette: () => audienceApi.current?.nearest(camera.position) ?? null,
      lighting: () => lightApi.current?.state() ?? null,
      /** the renderer's tone-mapping exposure now, and set the hall exposure (store) */
      exposure: () => gl.toneMappingExposure,
      setExposure: (e: number) => store.getState().setExposure(e),
      worldScreen: (w: [number, number, number]) => {
        const p = new Vector3(...w).project(camera);
        const rect = gl.domElement.getBoundingClientRect();
        return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
      },
      renderInfo: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles }),
      /** the opening's faint hall beam: meshes in the scene (0 or 1) and the opacity it is drawn with */
      portBeam: () => {
        let meshes = 0;
        let opacity = 0;
        scene.traverse((o) => {
          if (o.userData.portBeam) {
            meshes++;
            opacity = ((o as unknown as { material: { uniforms: { uOpacity: { value: number } } } }).material.uniforms.uOpacity.value);
          }
        });
        return { meshes, opacity };
      },
      /** test only: hide or show the hall beam so a test can count the draw calls it adds */
      setPortBeamVisible: (v: boolean) =>
        scene.traverse((o) => {
          if (o.userData.portBeam) o.visible = v;
        }),
      hallInstances: () => hallApi.current?.instances() ?? null,
      instancesTotal: () => seatApi.current?.instancesTotal() ?? null,
      heroInstances: () => seatApi.current?.heroInstances() ?? null,
      seatStatus: (id: string) => seatApi.current?.statusOf(id) ?? null,
      backDeg: (id: string) => seatApi.current?.backDeg(id) ?? null,
      hitAt: (x: number, y: number) => seatApi.current?.hitAt(x, y) ?? null,
      partScreen: (id: string, part: string) => seatApi.current?.partScreen(id, new RegExp(part)) ?? null,
      setRecline: (t: number) => store.getState().setRecline(t),
      /** true when the camera has reached camera-controls' end pose (a stalled frame is not "at rest") */
      fly: () => {
        const f = lastFly.current;
        return f ? { startMs: f.startMs, duration: f.path.duration, endMs: f.endMs, frameElapsed: f.frameElapsed } : null;
      },
      flyAt: (t: number) => lastFly.current?.path.at(t).position ?? null,
      cameraRest: () => {
        if (!controls) return true;
        const end = controls.getPosition(new Vector3(), true);
        return end.distanceTo(camera.position) < 1e-3;
      },
      /** seat view look-around for tests: yaw 0 faces the screen (-z), pitch up is positive */
      lookDir: (yawDeg: number, pitchDeg: number) => {
        if (!controls) throw new Error("no controls");
        const y = (yawDeg * Math.PI) / 180;
        const p = (pitchDeg * Math.PI) / 180;
        const e = camera.position.clone();
        const d = new Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)).multiplyScalar(0.1);
        void controls.setLookAt(e.x, e.y, e.z, e.x + d.x, e.y + d.y, e.z + d.z, false);
      },
      lookAtSeatFront: (id: string) => {
        const seat = layout.seats.find((s) => s.id === id);
        if (!seat || !controls) throw new Error("unknown seat or no controls " + id);
        const [x, y, z] = seat.position;
        const fx = Math.sin(seat.rotationY);
        const fz = Math.cos(seat.rotationY);
        void controls.setLookAt(x + fx * 2.2, y + 0.9, z + fz * 2.2, x + fx * 0.4, y + 0.3, z + fz * 0.4, false);
      },
      seatMeshes: () => {
        let n = 0;
        scene.traverse((o) => {
          if (o instanceof InstancedMesh && o.userData.seatTier) n++;
        });
        return n;
      },
    };
    return () => {
      delete w.__focalpass;
    };
  }, [camera, controls, scene, gl, size, store, layout, venue, kitRef, seatApi, hallApi, lightApi, screenApi, audienceApi, markersApi]);
  return null;
}

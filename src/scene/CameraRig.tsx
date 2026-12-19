import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl as CCImpl } from "@react-three/drei";
import { BackSide, BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from "three";
import type { CameraPose } from "@/venue/camera";
import type { Vec3 } from "@/venue/layout";
import { flyPath, type FlyPath } from "@/venue/flyPath";
import type { CameraScript } from "@/state/view";
import type { Box } from "@/venue/bounds";

type CameraControlsImpl = CameraControls;

/** bounds: where the free camera may be (hallInterior); orbit and zoom stop at its walls (owner 2026-12-06). */
type Props = { pose: CameraPose; lookAround: boolean; script?: CameraScript | null; cut?: number; bounds?: Box; touch?: "default" | "scroll" };

const LOOK_AHEAD = 0.1;
/** Metres between the views' box (hallInterior) and the collider walls; less than every inset in bounds.ts. */
const COLLIDER_SLACK = 0.3;

/** The last seat fly-in, readable by the test hooks. */
export type FlyRecord = { path: FlyPath; startMs: number; endMs: number | null; frameElapsed: number | null };
export const lastFly: { current: FlyRecord | null } = { current: null };
/** The running camera script (the opening's beam ride), readable by the test hooks; elapsed is null while it holds at its start. */
export const lastScript: { current: { active: boolean; elapsed: number | null } } = { current: { active: false, elapsed: null } };

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Flight = { record: FlyRecord; end: [number, number, number, number, number, number]; fov: number };

/**
 * Moves the camera to `pose`. Overview and section moves use camera-controls' damping
 * (smoothTime); a fly-in to a seat follows the shared fly-in path (src/venue/flyPath.ts) on the wall
 * clock, so a long frame skips ahead instead of slowing the flight, and the inspector replays the same
 * path. In seat view the orbit target sits just ahead of the eye, so dragging turns the head instead of
 * circling the screen.
 */
export function CameraRig({ pose, lookAround, script = null, cut = 0, bounds, touch = "default" }: Props) {
  // The hall's inside as one invisible collider: camera-controls casts from the target to the camera and stops
  // the camera at the first wall it meets (BackSide: seen from inside, the faces point inward). Never rendered.
  const walls = useMemo(() => {
    if (!bounds) return null;
    // the walls stand COLLIDER_SLACK outside the box the views are chosen in (still inside the real walls): a view
    // placed on the collider is nudged by it every frame and never comes to rest
    const size = [0, 1, 2].map((i) => bounds.max[i] - bounds.min[i] + 2 * COLLIDER_SLACK) as [number, number, number];
    const m = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ side: BackSide }));
    m.position.set(...([0, 1, 2].map((i) => (bounds.max[i] + bounds.min[i]) / 2) as [number, number, number]));
    m.updateMatrixWorld(true);
    return m;
  }, [bounds]);
  useEffect(
    () => () => {
      walls?.geometry.dispose();
      (walls?.material as MeshBasicMaterial | undefined)?.dispose();
    },
    [walls],
  );
  const ref = useRef<CameraControlsImpl>(null);
  const get = useThree((s) => s.get);
  const fovTarget = useRef(pose.fov);
  const placed = useRef(false);
  const flight = useRef<Flight | null>(null);
  const lastCut = useRef(cut);
  const scriptRef = useRef(script);

  // declared before the pose effect so a script start/end is seen by it in the same commit
  useEffect(() => {
    scriptRef.current = script;
    const c = ref.current;
    lastScript.current = { active: !!script, elapsed: null };
    if (!c || !script) return;
    // the script owns the camera: no visitor input, no distance limits, no flight in progress
    if (flight.current) {
      flight.current.record.endMs ??= performance.now();
      flight.current = null;
    }
    c.enabled = false;
    c.colliderMeshes = [];
    c.minDistance = 0;
    c.maxDistance = Infinity;
  }, [script]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (scriptRef.current) return;
    // First placement is instant: the page opens on the overview instead of flying in from the origin.
    // A cut (the end of a script, which already stands on this pose) is instant too.
    const isCut = cut !== lastCut.current;
    lastCut.current = cut;
    const animate = placed.current && !prefersReducedMotion() && !isCut;
    placed.current = true;
    const cam = get().camera as PerspectiveCamera;
    const [px, py, pz] = pose.position;
    let [tx, ty, tz] = pose.target;
    if (lookAround) {
      const d = new Vector3(tx - px, ty - py, tz - pz).normalize().multiplyScalar(LOOK_AHEAD);
      [tx, ty, tz] = [px + d.x, py + d.y, pz + d.z];
    }
    if (flight.current) {
      flight.current.record.endMs ??= performance.now();
      flight.current = null;
    }
    c.enabled = true;
    // free orbit (overview / section) stops at the walls; seat look-around turns in place and needs none
    c.colliderMeshes = walls && !lookAround ? [walls] : [];
    c.smoothTime = 0.45;
    c.minDistance = lookAround ? LOOK_AHEAD * 0.5 : 2;
    c.maxDistance = lookAround ? LOOK_AHEAD * 2 : 80;
    c.maxPolarAngle = lookAround ? Math.PI : (80 * Math.PI) / 180;
    c.azimuthRotateSpeed = lookAround ? -0.35 : 0.6;
    c.polarRotateSpeed = lookAround ? -0.35 : 0.6;
    c.truckSpeed = 0;
    c.dollySpeed = lookAround ? 0 : 0.6;
    fovTarget.current = pose.fov;
    // Touch: in overview/section one finger scrolls the page (two fingers orbit); in seat view one finger looks
    // around, except where the page must scroll past the stage (home, touch "scroll"): there two fingers look around.
    const { ACTION } = CCImpl;
    const oneLooks = lookAround && touch === "default";
    c.touches.one = oneLooks ? ACTION.TOUCH_ROTATE : ACTION.NONE;
    c.touches.two = lookAround ? (oneLooks ? ACTION.NONE : ACTION.TOUCH_ROTATE) : ACTION.TOUCH_DOLLY_ROTATE;
    // the wheel scrolls the page where the stage fills the screen (home): it must never trap the scroll
    c.mouseButtons.wheel = touch === "scroll" ? ACTION.NONE : ACTION.DOLLY;

    if (animate && lookAround) {
      const from: CameraPose = {
        position: cam.position.toArray() as Vec3,
        target: c.getTarget(new Vector3(), false).toArray() as Vec3,
        fov: cam.fov,
      };
      const record: FlyRecord = { path: flyPath(from, pose, bounds?.max[1]), startMs: performance.now(), endMs: null, frameElapsed: null };
      lastFly.current = record;
      flight.current = { record, end: [px, py, pz, tx, ty, tz], fov: pose.fov };
      // The path, not the visitor, drives the camera until it lands; distance limits apply after.
      c.enabled = false;
      c.minDistance = 0;
      c.maxDistance = Infinity;
      return;
    }
    if (!animate) {
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
    void c.setLookAt(px, py, pz, tx, ty, tz, animate);
  }, [pose, lookAround, get, cut, walls, bounds, touch]);

  useFrame((state, dt) => {
    const camera = state.camera as PerspectiveCamera;
    const f = flight.current;
    const c = ref.current;
    const sc = scriptRef.current;
    if (sc && c) {
      const now = performance.now();
      const elapsed = now < sc.startMs ? null : (now - sc.startMs) / 1000;
      const p = sc.path.at(elapsed ?? 0);
      void c.setLookAt(...p.position, ...p.target, false);
      camera.fov = p.fov;
      fovTarget.current = p.fov;
      c.update(0);
      camera.updateProjectionMatrix();
      lastScript.current = { active: true, elapsed };
      return;
    }
    if (f && c) {
      const now = performance.now();
      const elapsed = (now - f.record.startMs) / 1000;
      if (elapsed >= f.record.path.duration) {
        flight.current = null;
        c.minDistance = LOOK_AHEAD * 0.5;
        c.maxDistance = LOOK_AHEAD * 2;
        void c.setLookAt(...f.end, false);
        camera.fov = f.fov;
        f.record.endMs = now;
        f.record.frameElapsed = f.record.path.duration;
        c.enabled = true;
      } else {
        const p = f.record.path.at(elapsed);
        void c.setLookAt(...p.position, ...p.target, false);
        camera.fov = p.fov;
        f.record.frameElapsed = elapsed;
      }
      c.update(0);
      camera.updateProjectionMatrix();
      return;
    }
    const diff = fovTarget.current - camera.fov;
    if (Math.abs(diff) < 0.01) return;
    camera.fov += diff * Math.min(1, dt * 6);
    if (Math.abs(fovTarget.current - camera.fov) < 0.05) camera.fov = fovTarget.current;
    camera.updateProjectionMatrix();
  });

  return <CameraControls ref={ref} makeDefault />;
}

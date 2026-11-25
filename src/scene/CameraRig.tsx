import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl as CCImpl } from "@react-three/drei";
import { PerspectiveCamera, Vector3 } from "three";

type CameraControlsImpl = CameraControls;
import type { CameraPose } from "@/venue/camera";

type Props = { pose: CameraPose; lookAround: boolean };

const LOOK_AHEAD = 0.1;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Moves the camera to `pose` with an eased transition (camera-controls smoothTime). In seat view the
 * orbit target sits just ahead of the eye, so dragging turns the head instead of circling the screen.
 */
export function CameraRig({ pose, lookAround }: Props) {
  const ref = useRef<CameraControlsImpl>(null);
  const get = useThree((s) => s.get);
  const fovTarget = useRef(pose.fov);
  const placed = useRef(false);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // First placement is instant: the page opens on the overview instead of flying in from the origin.
    const animate = placed.current && !prefersReducedMotion();
    placed.current = true;
    const [px, py, pz] = pose.position;
    let [tx, ty, tz] = pose.target;
    if (lookAround) {
      const d = new Vector3(tx - px, ty - py, tz - pz).normalize().multiplyScalar(LOOK_AHEAD);
      [tx, ty, tz] = [px + d.x, py + d.y, pz + d.z];
    }
    c.smoothTime = 0.45;
    c.minDistance = lookAround ? LOOK_AHEAD * 0.5 : 2;
    c.maxDistance = lookAround ? LOOK_AHEAD * 2 : 80;
    c.maxPolarAngle = lookAround ? Math.PI : (80 * Math.PI) / 180;
    c.azimuthRotateSpeed = lookAround ? -0.35 : 0.6;
    c.polarRotateSpeed = lookAround ? -0.35 : 0.6;
    c.truckSpeed = 0;
    c.dollySpeed = lookAround ? 0 : 0.6;
    fovTarget.current = pose.fov;
    if (!animate) {
      const cam = get().camera as PerspectiveCamera;
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
    }
    // Touch: in overview/section one finger scrolls the page (two fingers orbit); in seat view one finger looks around.
    const { ACTION } = CCImpl;
    c.touches.one = lookAround ? ACTION.TOUCH_ROTATE : ACTION.NONE;
    c.touches.two = lookAround ? ACTION.NONE : ACTION.TOUCH_DOLLY_ROTATE;
    void c.setLookAt(px, py, pz, tx, ty, tz, animate);
  }, [pose, lookAround, get]);

  useFrame((state, dt) => {
    const camera = state.camera as PerspectiveCamera;
    const diff = fovTarget.current - camera.fov;
    if (Math.abs(diff) < 0.01) return;
    camera.fov += diff * Math.min(1, dt * 6);
    if (Math.abs(fovTarget.current - camera.fov) < 0.05) camera.fov = fovTarget.current;
    camera.updateProjectionMatrix();
  });

  return <CameraControls ref={ref} makeDefault />;
}

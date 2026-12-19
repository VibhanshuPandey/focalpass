/* eslint-disable react-hooks/immutability -- three.js material uniforms are set up imperatively */
import { useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, BackSide, CylinderGeometry, Matrix4, ShaderMaterial, Vector3 } from "three";
import type { Venue } from "@/venue/schema";
import type { CameraScript } from "@/state/view";
import { PORT_BEAM_HALF_ANGLE, PORT_BEAM_SECONDS, portBeamAlpha, portBeamOutside, portBeamShape, portBeamSide } from "@/venue/beamRide";

const VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
/**
 * A faint volume: the cone's far shell (BackSide) marks where each view ray leaves the beam; the ray is marched
 * from the camera to that point and dust density is summed. Density falls off softly toward the cone's edge
 * (no hard cone) and with distance from the lens, so it is brightest near the port. It works from inside the
 * beam (the camera starts the ride in it) as well as from outside.
 */
const FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uApex;
  uniform vec3 uDir;
  uniform float uTan;
  uniform float uA0;
  uniform float uA1;
  uniform float uSide;
  varying vec3 vWorld;
  const int STEPS = 14;
  void main() {
    vec3 ro = cameraPosition;
    vec3 span = vWorld - ro;
    float len = length(span);
    vec3 rd = span / max(len, 1e-4);
    float dt = len / float(STEPS);
    float sum = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = ro + rd * ((float(i) + 0.5) * dt);
      vec3 rel = p - uApex;
      float a = dot(rel, uDir);
      float r = length(rel - uDir * a);
      float u = r / max(a * uTan, 1e-4);
      float edge = 1.0 - smoothstep(0.25, 1.0, u);
      float x = clamp((a - uA0) / (uA1 - uA0), 0.0, 1.0);
      float inRange = step(uA0, a) * step(a, uA1);
      // brightest near the port; seen from the side (the camera has dropped out of the beam) it fades far less
      // along its length, so the shaft reads all the way to the screen
      float fall = mix(pow(1.0 - x, 1.5), 1.0 - 0.55 * x, uSide);
      sum += edge * edge * fall * inRange * dt;
    }
    float k = clamp(sum * 0.35, 0.0, 1.0);
    gl_FragColor = vec4(vec3(1.0, 0.95, 0.86), uOpacity * k);
  }
`;

/**
 * The live ride: the projector's beam carries on from the port toward the screen, matching the film's at the
 * seam, a visible shaft once the camera drops out under it, fading out as the ride lands (beamRide.ts). ONE additive, unlit, shadowless mesh (one draw call) that is removed from the
 * scene once it has faded (the hall sits near the 60 draw-call cap, TODO plan 3 notes).
 */
export function PortBeam({ venue, script }: { venue: Venue; script: CameraScript | null }) {
  const [doneFor, setDoneFor] = useState<CameraScript | null>(null);
  const shape = useMemo(() => portBeamShape(venue), [venue]);
  const { geometry, material } = useMemo(() => {
    const s = shape;
    // CylinderGeometry runs along +Y with radiusTop at +Y: the screen end on top, the port end at the bottom
    const len = Math.hypot(s.end[0] - s.mouth[0], s.end[1] - s.mouth[1], s.end[2] - s.mouth[2]);
    const geo = new CylinderGeometry(s.endRadius * 1.02, s.mouthRadius, len, 40, 1, false);
    const dir = new Vector3(s.end[0] - s.mouth[0], s.end[1] - s.mouth[1], s.end[2] - s.mouth[2]).normalize();
    const mid = new Vector3((s.end[0] + s.mouth[0]) / 2, (s.end[1] + s.mouth[1]) / 2, (s.end[2] + s.mouth[2]) / 2);
    geo.applyMatrix4(rotateYTo(dir).setPosition(mid));
    const mat = new ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0 },
        uApex: { value: new Vector3(...s.apex) },
        uDir: { value: dir.clone() },
        uTan: { value: Math.tan(PORT_BEAM_HALF_ANGLE) },
        uA0: { value: Math.hypot(s.mouth[0] - s.apex[0], s.mouth[1] - s.apex[1], s.mouth[2] - s.apex[2]) },
        uA1: { value: Math.hypot(s.end[0] - s.apex[0], s.end[1] - s.apex[1], s.end[2] - s.apex[2]) },
        uSide: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: BackSide,
      toneMapped: false,
    });
    return { geometry: geo, material: mat };
  }, [shape]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(({ camera }) => {
    if (!script) return;
    const e = (performance.now() - script.startMs) / 1000; // -Infinity while held at the port
    const c = camera.position;
    const out = portBeamOutside(shape, [c.x, c.y, c.z]);
    material.uniforms.uOpacity.value = portBeamAlpha(e, out);
    material.uniforms.uSide.value = portBeamSide(out);
    if (e >= PORT_BEAM_SECONDS && doneFor !== script) setDoneFor(script);
  });
  if (!script || doneFor === script) return null;
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={4} castShadow={false} receiveShadow={false} userData={{ portBeam: true }} />;
}

/** Rotation matrix turning +Y onto the unit vector d. */
function rotateYTo(d: Vector3): Matrix4 {
  const y = new Vector3(0, 1, 0);
  const axis = y.clone().cross(d);
  const s = axis.length();
  const m = new Matrix4();
  if (s < 1e-9) return d.y >= 0 ? m : m.makeRotationX(Math.PI);
  m.makeRotationAxis(axis.normalize(), Math.atan2(s, y.dot(d)));
  return m;
}

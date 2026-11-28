/* eslint-disable react-hooks/immutability -- three.js material and uniforms are set up imperatively */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, MeshBasicMaterial, SRGBColorSpace, TextureLoader, Vector4, type Texture } from "three";
import type { Venue } from "@/venue/schema";
import { ASPECT, pictureRect, type PictureFormat } from "@/venue/screen";
import type { ViewStore } from "@/state/view";
import { SCREEN_BASE, SCREEN_MATERIAL } from "./HallLights";

export const PICTURE_URL = "/pictures/screen.webp";
/** The picture file is 2.39:1; Flat shows its centre. */
const FILE_ASPECT = ASPECT.scope;
const SECONDS = 1.2;
/** Unlit screen cloth outside the projected picture. */
const CLOTH = [0.004, 0.0043, 0.005]; // linear; about 0.05 on screen

export type ScreenApi = { format(): { format: PictureFormat; settled: boolean } };

type Rect = { width: number; height: number; bottom: number; crop: number };
const rectOf = (f: PictureFormat, screen: Venue["screen"]): Rect => ({ ...pictureRect(f, screen), crop: ASPECT[f] / FILE_ASPECT });
const mix = (a: Rect, b: Rect, k: number): Rect => ({
  width: a.width + (b.width - a.width) * k,
  height: a.height + (b.height - a.height) * k,
  bottom: a.bottom + (b.bottom - a.bottom) * k,
  crop: a.crop + (b.crop - a.crop) * k,
});

/**
 * Curved screen showing our picture inside the masked area (Scope / Flat, constant height). Its
 * brightness is scaled by HallLights through the material colour. Without the picture (failed
 * load) the screen stays plain white, as before.
 */
export function Screen({ venue, store, apiRef }: { venue: Venue; store: ViewStore; apiRef: { current: ScreenApi | null } }) {
  const { width, height, curveRadius, elevation } = venue.screen;
  const arc = width / curveRadius;
  const [picture, setPicture] = useState<Texture | null>(null);

  useEffect(() => {
    let alive = true;
    new TextureLoader().load(
      PICTURE_URL,
      (t) => {
        t.colorSpace = SRGBColorSpace;
        if (alive) setPicture(t);
      },
      undefined,
      () => console.warn("FocalPass: screen picture failed to load, showing a plain screen"),
    );
    return () => {
      alive = false;
    };
  }, []);

  // x: picture width, y: height, z: bottom edge, w: horizontal share of the file shown
  const rect = useMemo(() => ({ value: new Vector4() }), []);
  const material = useMemo(() => {
    const m = new MeshBasicMaterial({ color: SCREEN_BASE, side: DoubleSide, toneMapped: false });
    m.name = SCREEN_MATERIAL;
    return m;
  }, []);

  useEffect(() => {
    material.map = picture;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.picRect = rect;
      shader.uniforms.screenSize = { value: [width, height, elevation] };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec4 picRect;
uniform vec3 screenSize;`,
        )
        .replace(
          "#include <map_fragment>",
          `#ifdef USE_MAP
  // screen point in metres: s along the arc from the centre, y above the floor
  // the cylinder's u runs right-to-left as seen from the seats, so flip it
  float s = ( 0.5 - vMapUv.x ) * screenSize.x;
  float y = screenSize.z + vMapUv.y * screenSize.y;
  vec2 rel = vec2( s / picRect.x, ( y - picRect.z ) / picRect.y );
  bool inside = abs( rel.x ) <= 0.5 && rel.y >= 0.0 && rel.y <= 1.0;
  vec2 tuv = vec2( 0.5 + rel.x * picRect.w, rel.y );
  diffuseColor.rgb = inside ? diffuseColor.rgb * texture2D( map, tuv ).rgb : vec3( ${CLOTH.join(", ")} );
#endif`,
        );
    };
    material.needsUpdate = true;
  }, [material, picture, rect, width, height, elevation]);

  const anim = useRef({ from: rectOf(store.getState().format, venue.screen), to: rectOf(store.getState().format, venue.screen), start: -1, format: store.getState().format, settled: true });
  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (s.format === prev.format) return;
        const a = anim.current;
        const now = performance.now() / 1000;
        const k = a.start < 0 ? 1 : Math.min(1, (now - a.start) / SECONDS);
        a.from = mix(a.from, a.to, k * k * (3 - 2 * k));
        a.to = rectOf(s.format, venue.screen);
        a.start = now;
        a.format = s.format;
        a.settled = false;
      }),
    [store, venue.screen],
  );
  useFrame(() => {
    const a = anim.current;
    const k = a.start < 0 ? 1 : Math.min(1, (performance.now() / 1000 - a.start) / SECONDS);
    const r = mix(a.from, a.to, k * k * (3 - 2 * k));
    rect.value.set(r.width, r.height, r.bottom, r.crop);
    a.settled = k >= 1;
  });

  useEffect(() => {
    apiRef.current = { format: () => ({ format: anim.current.format, settled: anim.current.settled }) };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  return (
    <mesh position={[0, elevation + height / 2, curveRadius]} name="screen" material={material}>
      <cylinderGeometry args={[curveRadius, curveRadius, height, 48, 1, true, Math.PI - arc / 2, arc]} />
    </mesh>
  );
}

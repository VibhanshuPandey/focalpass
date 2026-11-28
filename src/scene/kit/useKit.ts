import { useMemo } from "react";
import { useGLTF, useTexture } from "@react-three/drei";
import { NoColorSpace, SRGBColorSpace, type Texture } from "three";
import { kit as manifest } from "@/venue/kitManifest";
import type { Lod } from "@/venue/lod";
import { splitNodes, type Part } from "./kitParts";

export const KIT_BASE = "/models/kit/";

export type SeatKit = { lod: Record<Lod, Record<string, Part[]>>; glowMask: Texture };
export type Kit = {
  standard: SeatKit & { goldMap: Texture };
  recliner: SeatKit;
  hall: Record<string, Part[]>;
};

const url = (f: string) => KIT_BASE + f;
const FILES = [manifest.standard.file, manifest.recliner.file, manifest.hall.file].map(url);
const TEXTURES = [manifest.standard.variants.gold, manifest.standard.glowMask, manifest.recliner.glowMask].map(url);

function seatKit(scene: Parameters<typeof splitNodes>[0], lodMeshes: Record<"0" | "1" | "2", string[]>) {
  const lod = {
    0: splitNodes(scene, lodMeshes["0"]),
    1: splitNodes(scene, lodMeshes["1"]),
    2: splitNodes(scene, lodMeshes["2"]),
  };
  // hero meshes carry ambient occlusion in COLOR_0
  for (const parts of Object.values(lod[0]))
    for (const p of parts) if (p.geometry.getAttribute("color")) p.material.vertexColors = true;
  return lod;
}

/** glTF UV convention (no flip); gold base colour is colour data, glow masks are plain data. */
function setupTextures(loaded: Texture | Texture[]) {
  const list = Array.isArray(loaded) ? loaded : [loaded];
  list.forEach((t, i) => {
    t.flipY = false;
    t.colorSpace = i === 0 ? SRGBColorSpace : NoColorSpace;
    t.needsUpdate = true;
  });
}

/**
 * Loads the Blender kit (three GLBs with meshopt, plus the gold base colour and the glow masks).
 * Suspends while loading and throws on failure: wrap it in Suspense and an error boundary.
 */
export function useKit(): Kit {
  const [std, rec, hall] = useGLTF(FILES, false, true);
  const [gold, glowStd, glowRec] = useTexture(TEXTURES, setupTextures);
  return useMemo(() => {
    return {
      standard: { lod: seatKit(std.scene, manifest.standard.lodMeshes), glowMask: glowStd, goldMap: gold },
      recliner: { lod: seatKit(rec.scene, manifest.recliner.lodMeshes), glowMask: glowRec },
      hall: splitNodes(hall.scene, manifest.hall.modules),
    };
  }, [std, rec, hall, gold, glowStd, glowRec]);
}

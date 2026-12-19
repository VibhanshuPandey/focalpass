import { Color, type Material, type MeshStandardMaterial, type Texture } from "three";

export type SeatMaterialOpts = {
  /** Gold baked atlas: sampled instead of `map` where instanceVariant = 1 (LOD meshes). */
  goldMap?: Texture;
  /** Hero fabric: multiply the base colour by this where instanceVariant = 1. */
  goldRatio?: Color;
  /** Glow mask (data texture, TEXCOORD_0): emissive = status colour x mask (LOD meshes). */
  glowMask?: Texture;
  /** Hero piping (M_Glow): the whole surface glows in the status colour. */
  glowAll?: boolean;
};

/**
 * Clones a kit material and teaches it two per-instance attributes: `instanceVariant` (0 silver /
 * 1 gold) and `instanceStatus` (linear RGB emissive). Status and variant are uniforms/attributes,
 * never new meshes (spec).
 */
export function patchSeatMaterial(material: Material, opts: SeatMaterialOpts): Material {
  const m = material.clone() as MeshStandardMaterial;
  if (opts.glowAll && m.emissive) {
    m.emissive = new Color(0, 0, 0);
    m.emissiveMap = null;
  }
  const flags = [opts.goldMap ? "G" : "", opts.goldRatio ? "R" : "", opts.glowMask ? "M" : "", opts.glowAll ? "A" : ""].join("");
  m.customProgramCacheKey = () => `seat-${flags}`;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.seatGoldMap = { value: opts.goldMap ?? null };
    shader.uniforms.seatGlowMask = { value: opts.glowMask ?? null };
    shader.uniforms.seatGoldRatio = { value: opts.goldRatio ?? new Color(1, 1, 1) };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float instanceVariant;
attribute vec3 instanceStatus;
varying float vSeatVariant;
varying vec3 vSeatStatus;
varying vec2 vSeatUv;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vSeatVariant = instanceVariant;
vSeatStatus = instanceStatus;
vSeatUv = uv;`,
      );
    let frag = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
uniform sampler2D seatGoldMap;
uniform sampler2D seatGlowMask;
uniform vec3 seatGoldRatio;
varying float vSeatVariant;
varying vec3 vSeatStatus;
varying vec2 vSeatUv;`,
    );
    if (opts.goldMap)
      frag = frag.replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
  vec4 seatSilver = texture2D( map, vMapUv );
  vec4 seatGold = texture2D( seatGoldMap, vMapUv );
  diffuseColor *= mix( seatSilver, seatGold, vSeatVariant );
#endif`,
      );
    if (opts.goldRatio)
      frag = frag.replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb *= mix( vec3( 1.0 ), seatGoldRatio, vSeatVariant );");
    const glow = opts.glowAll
      ? "totalEmissiveRadiance += vSeatStatus;"
      : opts.glowMask
        ? "totalEmissiveRadiance += vSeatStatus * texture2D( seatGlowMask, vSeatUv ).r;"
        : "";
    if (glow) frag = frag.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n  ${glow}`);
    shader.fragmentShader = frag;
  };
  return m;
}

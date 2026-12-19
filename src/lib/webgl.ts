let cached: boolean | undefined;

/** True when the browser can create a WebGL context (cached after the first check). */
export function hasWebGL(): boolean {
  if (cached !== undefined) return cached;
  try {
    const c = document.createElement("canvas");
    cached = Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    cached = false;
  }
  return cached;
}

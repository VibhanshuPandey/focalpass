/**
 * Chromium flags for the 3D tests. Default: the machine's real GPU (the scene is tuned for phone
 * GPUs; CPU rendering runs it at ~1 FPS, which breaks every time-bound check). Set
 * E2E_SWIFTSHADER=1 to force software WebGL on a machine without a GPU.
 */
const angle = process.platform === "win32" ? "d3d11" : "default";
export const browserArgs = process.env.E2E_SWIFTSHADER
  ? ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
  : [`--use-angle=${angle}`, "--enable-gpu", "--enable-webgl", "--ignore-gpu-blocklist"];

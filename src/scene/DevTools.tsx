import { Stats } from "@react-three/drei";

/** Dev-only frame-rate panel. Never mounted in production builds. */
export function DevTools() {
  if (process.env.NODE_ENV !== "development") return null;
  return <Stats className="!left-auto !right-0" />;
}

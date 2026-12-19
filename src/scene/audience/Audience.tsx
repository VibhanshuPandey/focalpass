/* eslint-disable react-hooks/immutability -- R3F instancing: instance buffers are rewritten in useFrame by design */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Frustum, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Sphere, Vector3 } from "three";
import type { Layout } from "@/venue/layout";
import { eyePoint } from "@/venue/camera";
import type { Occupancy } from "@/state/occupancy";
import type { ViewStore } from "@/state/view";
import { silhouetteGeometry } from "./silhouette";

export type AudienceApi = { instances(): { placed: number; drawn: number }; nearest(from: Vector3): number | null };

type Props = { layout: Layout; occupancy: Occupancy; store: ViewStore; apiRef: { current: AudienceApi | null } };

/**
 * Other moviegoers: a silhouette in every sold seat (not wheelchair spaces, not the seat you are
 * sitting in), one InstancedMesh, culled per instance against the view.
 */
export function Audience({ layout, occupancy, store, apiRef }: Props) {
  const people = useMemo(() => {
    const up = new Vector3(0, 1, 0);
    return layout.seats
      .filter((s) => occupancy.seats[s.id] === "sold" && s.access !== "wheelchair")
      .map((s) => {
        const at = new Vector3(...eyePoint(s, 0));
        return { id: s.id, at, matrix: new Matrix4().compose(at, new Quaternion().setFromAxisAngle(up, s.rotationY), new Vector3(1, 1, 1)) };
      });
  }, [layout, occupancy]);

  const mesh = useMemo(() => {
    const m = new InstancedMesh(silhouetteGeometry(), new MeshStandardMaterial({ color: "#0d0e12", roughness: 0.92 }), Math.max(1, people.length));
    m.frustumCulled = false;
    m.count = 0;
    m.name = "audience";
    return m;
  }, [people.length]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as MeshStandardMaterial).dispose();
    },
    [mesh],
  );

  const state = useRef({ last: new Matrix4(), key: "", placed: 0, drawn: [] as Vector3[] });
  const frustum = useMemo(() => new Frustum(), []);
  const viewProj = useMemo(() => new Matrix4(), []);
  const sphere = useMemo(() => new Sphere(new Vector3(), 0.35), []);

  useFrame(({ camera }) => {
    const s = store.getState();
    const st = state.current;
    const sitting = s.mode === "seat" ? s.seatId : undefined;
    const key = `${s.audience}|${sitting}`;
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (key === st.key && st.last.equals(viewProj)) return;
    st.key = key;
    st.last.copy(viewProj);
    frustum.setFromProjectionMatrix(viewProj);
    let n = 0;
    let placed = 0;
    st.drawn = [];
    if (s.audience)
      for (const p of people) {
        if (p.id === sitting) continue;
        placed++;
        sphere.center.copy(p.at);
        if (!frustum.intersectsSphere(sphere)) continue;
        mesh.setMatrixAt(n++, p.matrix);
        st.drawn.push(p.at);
      }
    st.placed = s.audience ? placed : people.filter((p) => p.id !== sitting).length;
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
  });

  useEffect(() => {
    apiRef.current = {
      instances: () => ({ placed: state.current.placed, drawn: mesh.count }),
      nearest: (from) => (state.current.drawn.length ? Math.min(...state.current.drawn.map((p) => p.distanceTo(from))) : null),
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, mesh]);

  return <primitive object={mesh} />;
}

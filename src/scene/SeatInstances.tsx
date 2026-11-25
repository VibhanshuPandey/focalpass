import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { Seat } from "@/venue/layout";
import type { Tier, Venue } from "@/venue/schema";
import { seatGeometry } from "./geometry";

type Props = {
  venue: Venue;
  tier: Tier;
  seats: Seat[];
  mode: "overview" | "section" | "seat";
  sectionId?: string;
  seatId?: string;
  onPick(seat: Seat): void;
};

const SELECTED = new Color("#ffffff");
const DRAG_PX = 6;
const DIM = new Color("#3a3f4c");

/** All seats of one tier in a single InstancedMesh (one draw call). */
export function SeatInstances({ venue, tier, seats, mode, sectionId, seatId, onPick }: Props) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => seatGeometry(tier.seatSpacingX * 0.86), [tier.seatSpacingX]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const one = new Vector3(1, 1, 1);
    seats.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rotationY);
      m.compose(new Vector3(...s.position), q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [seats]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const c = new Color();
    seats.forEach((s, i) => {
      c.set(venue.categories[s.category]?.color ?? "#888888");
      if (s.id === seatId) c.copy(SELECTED);
      else if (mode !== "overview" && s.sectionId !== sectionId) c.lerp(DIM, 0.7);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [seats, venue, mode, sectionId, seatId]);

  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined) return;
    // R3F fires onClick for any press+release on the same mesh, however far the pointer moved.
    // A drag (orbit or look-around) that ends over a seat must not pick it.
    if (e.delta > DRAG_PX) return;
    e.stopPropagation();
    const seat = seats[e.instanceId];
    if (seat) onPick(seat);
  };

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, seats.length]}
      userData={{ seatTier: tier.id }}
      onClick={pick}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <meshStandardMaterial roughness={0.7} />
    </instancedMesh>
  );
}

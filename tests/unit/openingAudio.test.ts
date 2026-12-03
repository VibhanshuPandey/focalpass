import { describe, expect, test } from "vitest";
import { LAYERS, SCHEDULE, createOpeningAudio, type Layer } from "@/opening/audio";

type Call = { node: string; method: string; args: unknown[] };
function fakeCtx() {
  const calls: Call[] = [];
  let n = 0;
  const param = (node: string) => {
    const p = {
      value: 1,
      setValueAtTime: (...a: unknown[]) => calls.push({ node, method: "set", args: a }),
      linearRampToValueAtTime: (...a: unknown[]) => calls.push({ node, method: "ramp", args: a }),
      setTargetAtTime: (...a: unknown[]) => calls.push({ node, method: "target", args: a }),
      cancelScheduledValues: (...a: unknown[]) => calls.push({ node, method: "cancel", args: a }),
    };
    return p;
  };
  const ctx = {
    currentTime: 0,
    destination: { id: "dest" },
    createGain() {
      const id = "gain" + n++;
      return { id, gain: param(id), connect: () => undefined, disconnect: () => undefined };
    },
    createBufferSource() {
      const id = "src" + n++;
      const s = {
        id,
        buffer: null as null | { name: string },
        loop: false,
        connect: () => undefined,
        disconnect: () => undefined,
        start: (...a: unknown[]) => calls.push({ node: id, method: "start:" + (s.buffer?.name ?? "?"), args: a }),
        stop: (...a: unknown[]) => calls.push({ node: id, method: "stop:" + (s.buffer?.name ?? "?"), args: a }),
      };
      return s;
    },
  };
  return { ctx, calls };
}
const buffers = Object.fromEntries(LAYERS.map((l) => [l, { name: l }])) as unknown as Record<Layer, AudioBuffer>;
const starts = (calls: Call[], layer: string) => calls.filter((c) => c.method === "start:" + layer).map((c) => c.args[0] as number);

describe("opening audio", () => {
  test("schedule follows the beats", () => {
    expect(SCHEDULE).toEqual({ clack: 0, reel: 0, strike: 2.3, hum: 2.3, note: 3.0, room: 3.0 });
  });

  test("start(at) schedules every layer from the press", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(10);
    expect(starts(calls, "clack")).toEqual([10]);
    expect(starts(calls, "reel")).toEqual([10]);
    expect(starts(calls, "strike")).toEqual([12.3]);
    expect(starts(calls, "hum")).toEqual([12.3]);
    expect(starts(calls, "note")).toEqual([13]);
    expect(starts(calls, "room")).toEqual([13]);
  });

  test("holdUntil moves the note and room to the new ride start; the hum keeps looping", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    a.holdUntil(4.2);
    expect(calls.some((c) => c.method === "stop:note")).toBe(true);
    expect(starts(calls, "note")).toEqual([3, 4.2]);
    expect(starts(calls, "room")).toEqual([3, 4.2]);
    expect(calls.some((c) => c.method === "stop:hum")).toBe(false);
    expect(a.debug().humLoop).toBe(true);
  });

  test("fadeOut ramps the master to 0 over the given time", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    ctx.currentTime = 1;
    a.fadeOut(300);
    const master = a.debug().master;
    const ramp = calls.find((c) => c.node === master && c.method === "ramp");
    expect(ramp?.args).toEqual([0, 1.3]);
  });

  test("setMuted silences the master without stopping sources", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    a.setMuted(true);
    const master = a.debug().master;
    expect(calls.some((c) => c.node === master && c.method === "target" && c.args[0] === 0)).toBe(true);
    expect(calls.some((c) => c.method.startsWith("stop:"))).toBe(false);
    a.setMuted(false);
    expect(calls.some((c) => c.node === master && c.method === "target" && c.args[0] === 1)).toBe(true);
  });
});

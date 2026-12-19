import { describe, expect, test } from "vitest";
import { BEATS } from "@/opening/timeline";
import { LAYERS, SCHEDULE, createOpeningAudio, type Layer } from "@/opening/audio";

type Call = { node: string; method: string; args: unknown[] };
function fakeCtx() {
  const calls: Call[] = [];
  let n = 0;
  const param = (node: string) => {
    const p = {
      value: 1,
      setValueAtTime: (...a: unknown[]) => calls.push({ node, method: "set", args: a }),
      exponentialRampToValueAtTime: (...a: unknown[]) => calls.push({ node, method: "exp", args: a }),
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
    createBiquadFilter() {
      const id = "filter" + n++;
      return { id, type: "", frequency: param(id), connect: () => undefined, disconnect: () => undefined };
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
    expect(SCHEDULE).toEqual({ reel: 0, lightsoff: 2.0, strike: 2.5, hum: 2.5, whoosh: 3.3, music: 4.0, room: 4.0 });
    expect(SCHEDULE).toEqual({
      reel: 0,
      lightsoff: BEATS.lightsOff,
      strike: BEATS.strike,
      hum: BEATS.strike,
      whoosh: BEATS.portIn,
      music: BEATS.seam,
      room: BEATS.seam,
    });
    expect(LAYERS).not.toContain("clack");
  });

  test("LAYERS includes music and whoosh, not note", () => {
    expect(LAYERS).toContain("music");
    expect(LAYERS).toContain("whoosh");
    expect(LAYERS).not.toContain("note" as never);
  });

  test("hum is muffled from the port to the seam", () => {
    const { ctx, calls } = fakeCtx();
    createOpeningAudio(ctx as unknown as AudioContext, buffers).start(10);
    const f = calls.filter((c) => c.node.startsWith("filter"));
    const set = f.findIndex((c) => c.method === "set");
    const exp = f.findIndex((c) => c.method === "exp");
    expect(f[set].args).toEqual([8000, 13.3]);
    expect(f[exp].args).toEqual([600, 14]);
    expect(set).toBeLessThan(exp);
  });

  test("hold keeps the hum muffled at the seam level", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    ctx.currentTime = 4.0;
    const before = calls.length;
    a.hold(4.0);
    a.holdUntil(4.3);
    const after = calls.slice(before).filter((c) => c.node.startsWith("filter"));
    expect(after).toEqual([]); // nothing resets the filter back to bright
    expect(calls.filter((c) => c.node.startsWith("filter") && c.method === "set").every((c) => c.args[0] === 8000)).toBe(true);
  });

  test("muted master covers whoosh and music", () => {
    const { ctx, calls } = fakeCtx();
    const sinks = new Map<string, string>();
    const real = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const s = real();
      s.connect = ((node: { id: string }) => sinks.set(s.buffer?.name ?? "?", node.id)) as never;
      return s;
    };
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    a.setMuted(true);
    const master = a.debug().master;
    expect(sinks.get("whoosh")).toBe(master);
    expect(sinks.get("music")).toBe(master);
    expect(calls.some((c) => c.node === master && c.method === "target" && c.args[0] === 0)).toBe(true);
  });

  test("start(at) schedules every layer from the press", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(10);
    expect(starts(calls, "reel")).toEqual([10]);
    expect(starts(calls, "lightsoff")).toEqual([12]);
    expect(starts(calls, "strike")).toEqual([12.5]);
    expect(starts(calls, "hum")).toEqual([12.5]);
    expect(starts(calls, "whoosh")).toEqual([13.3]);
    expect(starts(calls, "music")).toEqual([14]);
    expect(starts(calls, "room")).toEqual([14]);
  });

  test("holdUntil moves the music and room to the new ride start; the hum keeps looping", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    a.holdUntil(4.2);
    expect(calls.some((c) => c.method === "stop:music")).toBe(true);
    expect(starts(calls, "music")).toEqual([4, 4.2]);
    expect(starts(calls, "room")).toEqual([4, 4.2]);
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

  test("hold() at the seam keeps the hum full and drops the not-yet-started ride sounds", () => {
    const { ctx, calls } = fakeCtx();
    const a = createOpeningAudio(ctx as unknown as AudioContext, buffers);
    a.start(0);
    ctx.currentTime = 4.0;
    const before = calls.length;
    a.hold(4.0);
    const after = calls.slice(before);
    expect(after.some((c) => c.method === "stop:music")).toBe(true);
    expect(after.some((c) => c.method === "stop:room")).toBe(true);
    // hum pinned at full: cancel then set 1 at the hold time, no later ramp
    const hum = after.filter((c) => c.method === "cancel" || c.method === "set" || c.method === "ramp");
    expect(hum.some((c) => c.method === "set" && c.args[0] === 1 && c.args[1] === 4.0)).toBe(true);
    expect(after.some((c) => c.method === "ramp")).toBe(false);
    a.holdUntil(4.2);
    expect(starts(calls, "music")).toEqual([4, 4.2]);
    expect(calls.filter((c) => c.method === "stop:music").length).toBe(1);
  });
});

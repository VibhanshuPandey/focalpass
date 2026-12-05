# Copied from the global skill ~/.claude/skills/film-shot-language/scripts/camera_check.py on
# 2026-12-01 so the repo rebuilds without the skill installed (plan 4, Task 2). Keep in sync by hand.
"""Check an animated Blender camera for physically plausible motion.

Run inside Blender (MCP execute_blender_code: exec(open(path).read()) then run(...),
or headless: blender -b file.blend --python camera_check.py -- --camera CAM_Main --rig dolly).
Prints one JSON line: per-frame-range failures for speed, acceleration, focal change, clearance.

Rig limits are rough real-world maxima (metres, seconds):
  tripod: no travel; dolly: 1.5 m/s, 1.0 m/s^2; crane: 2.5 m/s, 1.5 m/s^2;
  cablecam: 8 m/s, 3 m/s^2; drone: 15 m/s, 6 m/s^2; handheld: 1.5 m/s, 2.5 m/s^2.
Local addition (FocalPass opening v3 fixes 2026-12-05): swing: 2.5 m/s, 2.0 m/s^2 (a cable rig or long crane
arm carrying a camera round an object: crane speed, a little more accel; not in the global skill's copy).
"""
import bpy, json, sys
from mathutils import Vector

RIGS = {"tripod": (0.05, 0.2), "dolly": (1.5, 1.0), "crane": (2.5, 1.5),
        "cablecam": (8.0, 3.0), "swing": (2.5, 2.0), "drone": (15.0, 6.0), "handheld": (1.5, 2.5)}

def run(camera="", rig="dolly", start=None, end=None, clearance=0.25, ignore=()):
    sc = bpy.context.scene
    cam = bpy.data.objects.get(camera) if camera else sc.camera
    if cam is None or cam.type != "CAMERA":
        return {"error": f"camera not found: {camera or '(scene camera)'}"}
    vmax, amax = RIGS[rig]
    fps = sc.render.fps / sc.render.fps_base
    s = sc.frame_start if start is None else start
    e = sc.frame_end if end is None else end
    keep = sc.frame_current
    pos, lens = [], []
    for f in range(s, e + 1):
        sc.frame_set(f)
        pos.append(cam.matrix_world.translation.copy())
        lens.append(cam.data.lens)
    sc.frame_set(keep)
    dt = 1.0 / fps
    vel = [(pos[i + 1] - pos[i]) / dt for i in range(len(pos) - 1)]
    fails = []
    for i, v in enumerate(vel):
        if v.length > vmax:
            fails.append({"frame": s + i, "issue": "speed", "value": round(v.length, 2), "limit": vmax})
    for i in range(len(vel) - 1):
        a = (vel[i + 1] - vel[i]).length / dt
        if a > amax:
            fails.append({"frame": s + i + 1, "issue": "acceleration", "value": round(a, 2), "limit": amax})
    for i in range(len(lens) - 1):
        if abs(lens[i + 1] - lens[i]) > 1e-4:
            fails.append({"frame": s + i + 1, "issue": "focal length changes mid-shot (zoom)", "value": round(lens[i + 1], 1)})
    deps = bpy.context.evaluated_depsgraph_get()
    skip = set(ignore) | {cam.name}
    dirs = [Vector(d) for d in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1))]
    for i, p in enumerate(pos):
        if i % 4:
            continue
        sc.frame_set(s + i)
        for d in dirs:
            hit, loc, _n, _idx, obj, _m = sc.ray_cast(deps, p, d, distance=clearance)
            if hit and obj and obj.name not in skip:
                fails.append({"frame": s + i, "issue": "too close to geometry", "object": obj.name, "distance": round((loc - p).length, 3)})
                break
    sc.frame_set(keep)
    seen, compact = set(), []
    for f in fails:
        k = (f["issue"], f.get("object"))
        if k not in seen:
            seen.add(k); compact.append(f)
    return {"camera": cam.name, "rig": rig, "frames": [s, e], "ok": not fails,
            "failures": len(fails), "first_of_each": compact}

if __name__ == "__main__" and "--" in sys.argv:
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--camera", default=""); ap.add_argument("--rig", default="dolly", choices=list(RIGS))
    ap.add_argument("--start", type=int); ap.add_argument("--end", type=int)
    ap.add_argument("--clearance", type=float, default=0.25)
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
    print(json.dumps(run(a.camera, a.rig, a.start, a.end, a.clearance)))

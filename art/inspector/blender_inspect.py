"""Seat inspector, Blender side (headless). Builds the review hall from the layout export, then for
each seat adds the physical checks to geometry.seat_report():
  clearance   ray casts from the eye, >= 0.25 m to anything (own seat back, arms, headrest, seat in front),
              upright and, for recliners, with the seat reclined;
  camera path the exported fly-in (desktop and phone) never comes within 0.25 m of anything the app
              shows at that moment (room surfaces the camera is outside of are cut away, as in the app);
              speed / acceleration / zoom are reported as information (owner, 2026-12-01);
  lighting    mean luminance of the visible screen in a seat render per lighting state: not clipped
              (< 2% of samples at 1.0), not near black (mean > 0.12).
Run through art/inspect_seats.py (`pnpm inspect`), or import and call setup() / inspect_seat()."""
import csv
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ART, "kit"))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402

import geometry  # noqa: E402
import scores  # noqa: E402

REPO = os.path.dirname(ART)


def write_scores_file(reports, lay):
    """src/venue/scores/<venue>.json, committed and read by the site."""
    vid = lay["venue"]
    return scores.write_scores(reports, os.path.join(REPO, "src", "venue", "venues", f"{vid}.json"),
                               os.path.join(REPO, "src", "venue", "scores", f"{vid}.json"), layout=lay)

CLEARANCE = 0.25
LUM_DARK, CLIP_MAX = 0.12, 0.02
STATES = ("pre-show", "trailers", "film")
OUT = os.path.join(ART, "out", "inspector")
SEAT_FOV = 70.0          # vertical, like the app's seat view
DIRS = [Vector((x, y, z)).normalized() for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)]
_STATE = {}


def setup(layout_path=None):
    """Kit + review hall (no seat reclined), surface tags for the cutaway, kit reach measurements."""
    from hall_modules import build_hall
    from seat_recliner import build_recliner
    from seat_standard import build_standard
    from vignette import LAYOUT, build_vignette, load_layout
    path = layout_path or LAYOUT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_standard()
    build_recliner()
    build_hall()
    build_vignette(path, reclined_seats=())
    lay = load_layout(path)
    hall = json.load(open(os.path.join(os.path.dirname(ART), "src", "venue", "venues", f"{lay['venue']}.json")))["hall"]
    surface = {"VG_Ceiling": "ceiling", "VG_BackWall": "back", "VG_Wall_1": "left", "VG_Wall_-1": "right"}
    for i, p in enumerate(lay["hall"]["placements"]):
        surface[f"VG_P_{i}"] = _mount_surface(p["position"], hall)
    _STATE.update(lay=lay, hall=hall, surface=surface, kit=_kit_reach(), seats={s["id"]: s for s in lay["seats"]})
    _render_setup()
    return lay


def _mount_surface(pos, hall, on=0.05):
    """Port of mountSurface() in src/venue/hall.ts."""
    x, y, z = pos
    if y >= hall["height"] - on:
        return "ceiling"
    if z >= hall["backZ"] - on:
        return "back"
    if x <= -hall["width"] / 2 + on:
        return "left"
    if x >= hall["width"] / 2 - on:
        return "right"
    return "interior"


CUTAWAY_ZONE = 1.0      # src/venue/hall.ts: a surface shows again once the camera is 1 m inside it


def _hidden_surfaces(eye, hall):
    """Port of hiddenSurfaces(): the surfaces the camera is outside of (engine eye)."""
    out = set()
    if eye[1] > hall["height"] - CUTAWAY_ZONE:
        out.add("ceiling")
    if eye[2] > hall["backZ"] - CUTAWAY_ZONE:
        out.add("back")
    if eye[0] < -hall["width"] / 2 + CUTAWAY_ZONE:
        out.add("left")
    if eye[0] > hall["width"] / 2 - CUTAWAY_ZONE:
        out.add("right")
    return out


def _kit_reach():
    """Reclined recliner, seat-local (front = -Y): footrest tip ahead of and back behind the origin."""
    c = bpy.data.collections["COL_VG_RecDown"]
    tip = back = 0.0
    for ob in c.objects:
        if ob.type != "MESH":
            continue
        m = ob.matrix_world if ob.parent else ob.matrix_basis
        if ob.parent:
            m = ob.parent.matrix_basis @ ob.matrix_parent_inverse @ ob.matrix_basis
        ys = [(m @ v.co).y for v in ob.data.vertices]
        if "Footrest" in ob.name or "Linkage" in ob.name:
            tip = max(tip, -min(ys))
        if "Back" in ob.name or "Glow" in ob.name:
            back = max(back, max(ys))
    return {"tip_reach": round(tip, 4), "back_reach": round(back, 4)}


def _blender(p):
    return Vector((-p[0], p[2], p[1]))


def _cast(origin, d, dist, skip=()):
    """First hit along d within dist, passing through objects named in skip. (distance, name) or None."""
    sc, deps = bpy.context.scene, bpy.context.evaluated_depsgraph_get()
    o, gone = origin.copy(), 0.0
    while gone < dist:
        hit, loc, _n, _i, obj, _m = sc.ray_cast(deps, o, d, distance=dist - gone)
        if not hit:
            return None
        t = (loc - origin).length
        if obj.name not in skip:
            return t, obj.name
        o, gone = loc + d * 1e-4, t + 1e-4
    return None


def clearance(eye_blender, reach=1.0, skip=()):
    best = (reach, None)
    for d in DIRS:
        h = _cast(eye_blender, d, reach, skip)
        if h and h[0] < best[0]:
            best = h
    return round(best[0], 4), best[1]


def _with_recline(seat_id, fn):
    s = _STATE["seats"][seat_id]
    ob = bpy.data.objects.get(f"VG_{s['row']}{s['number']}")
    prev = ob.instance_collection if ob else None
    if ob:
        ob.instance_collection = bpy.data.collections["COL_VG_RecDown"]
        bpy.context.view_layer.update()
    try:
        return fn()
    finally:
        if ob:
            ob.instance_collection = prev
            bpy.context.view_layer.update()


def _skip(p, hall, surface):
    hidden = _hidden_surfaces(p, hall)
    return {n for n, s in surface.items() if s in hidden}


def path_check(samples, step=4):
    """Clearance along an exported fly-in, cutting away the surfaces the camera is outside of.
    Every segment between consecutive samples is swept by five rays (its centre line and four lines
    0.25 m off it), so nothing thin slips between samples at speed; every step-th sample also gets a
    full 26-direction clearance reading (the reported minimum distance)."""
    hall, surface = _STATE["hall"], _STATE["surface"]
    worst = (CLEARANCE * 4, None, None)
    for k in range(len(samples) - 1):
        a, b = _blender(samples[k]["position"]), _blender(samples[k + 1]["position"])
        seg = b - a
        if seg.length < 1e-6:
            continue
        d = seg.normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u).normalized()
        skip = _skip(samples[k]["position"], hall, surface) | _skip(samples[k + 1]["position"], hall, surface)
        for off in (Vector((0, 0, 0)), u * CLEARANCE, -u * CLEARANCE, v * CLEARANCE, -v * CLEARANCE):
            h = _cast(a + off, d, seg.length, skip)
            if h and 0.0 < worst[0]:
                worst = (0.0, h[1], samples[k]["t"])
                break
    for k in range(0, len(samples), step):
        p = samples[k]["position"]
        dist, name = clearance(_blender(p), CLEARANCE * 4, _skip(p, hall, surface))
        if dist < worst[0]:
            worst = (dist, name, samples[k]["t"])
    motion = geometry.path_motion(samples, 30)
    return {"ok": worst[0] >= CLEARANCE, "min_clearance": worst[0], "nearest": worst[1], "at_t": worst[2],
            "max_speed": round(motion["max_speed"], 2), "max_accel": round(motion["max_accel"], 2),
            "zoom": motion["zoom"], "within_rig": motion["within_rig"]}


def _render_setup():
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 192, 108, 100
    sc.eevee.taa_render_samples = 8
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    cd = bpy.data.cameras.get("IN_Cam") or bpy.data.cameras.new("IN_Cam")
    cd.sensor_fit, cd.angle = "VERTICAL", math.radians(SEAT_FOV)
    cd.clip_start = 0.05
    cam = bpy.data.objects.get("IN_Cam") or bpy.data.objects.new("IN_Cam", cd)
    if cam.name not in bpy.data.collections["COL_Vignette"].objects:
        bpy.data.collections["COL_Vignette"].objects.link(cam)
    sc.camera = cam
    # screen sample points over the Scope picture (engine space)
    scr = _STATE["lay"]["screen"]
    f = scr["formats"]["scope"]
    r = scr["curveRadius"]
    pts = []
    for i in range(24):
        t = (-0.5 + (i + 0.5) / 24) * f["width"] / r
        for j in range(8):
            y = f["bottom"] + (j + 0.5) / 8 * f["height"]
            pts.append(_blender((r * math.sin(t), y, r * (1 - math.cos(t)) - 0.01)))
    _STATE["screen_pts"] = pts


def _aim(eye_engine):
    cam = bpy.context.scene.camera
    scr = _STATE["lay"]["screen"]
    eye = _blender(eye_engine)
    centre = _blender((0, scr["elevation"] + scr["height"] / 2, 0))
    cam.location = eye
    cam.rotation_euler = (centre - eye).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    return cam, eye


def screen_luminance(eye_engine, states=STATES, tmp=None):
    from vignette import set_lighting
    sc = bpy.context.scene
    cam, eye = _aim(eye_engine)
    visible = []
    for p in _STATE["screen_pts"]:
        v = world_to_camera_view(sc, cam, p)
        if not (0 <= v.x < 1 and 0 <= v.y < 1 and v.z > 0):
            continue
        d = p - eye
        h = _cast(eye, d.normalized(), d.length + 0.05)
        if h and h[1] == "VG_Screen":
            visible.append((int(v.x * sc.render.resolution_x), int(v.y * sc.render.resolution_y)))
    out = {"visible": round(len(visible) / len(_STATE["screen_pts"]), 3)}
    tmp = tmp or os.path.join(OUT, "_lum.png")
    os.makedirs(os.path.dirname(tmp), exist_ok=True)
    for st in states:
        set_lighting(st)
        sc.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp, check_existing=False)
        px = list(img.pixels)
        w = img.size[0]
        bpy.data.images.remove(img)
        lum, clipped = [], 0
        for x, y in visible:
            i = (y * w + x) * 4
            r_, g_, b_ = px[i], px[i + 1], px[i + 2]
            lum.append(0.2126 * r_ + 0.7152 * g_ + 0.0722 * b_)
            clipped += r_ >= 0.999 and g_ >= 0.999 and b_ >= 0.999
        mean = sum(lum) / len(lum) if lum else 0.0
        clip = clipped / len(lum) if lum else 0.0
        out[st] = {"mean": round(mean, 3), "clipped": round(clip, 3), "pass": bool(lum) and mean > LUM_DARK and clip < CLIP_MAX}
    set_lighting("pre-show")
    return out


def render_seat(seat_id, out_dir, state="trailers"):
    """Full-size PNGs of the seat view, upright and (recliners) reclined."""
    from vignette import set_lighting
    sc = bpy.context.scene
    s = _STATE["seats"][seat_id]
    keep = (sc.render.resolution_x, sc.render.resolution_y, sc.eevee.taa_render_samples)
    sc.render.resolution_x, sc.render.resolution_y, sc.eevee.taa_render_samples = 1280, 720, 64
    set_lighting(state)
    files = []
    poses = [("upright", s["eye"], False)] + ([("reclined", s["eyeReclined"], True)] if "eyeReclined" in s else [])
    for name, eye, rec in poses:
        def shot(eye=eye, name=name):
            _aim(eye)
            sc.render.filepath = os.path.join(out_dir, f"{seat_id}_{name}.png")
            bpy.ops.render.render(write_still=True)
            return sc.render.filepath
        files.append(_with_recline(seat_id, shot) if rec else shot())
    sc.render.resolution_x, sc.render.resolution_y, sc.eevee.taa_render_samples = keep
    set_lighting("pre-show")
    return files


def inspect_seat(seat_id, lighting=True, path=True):
    lay, s = _STATE["lay"], _STATE["seats"][seat_id]
    r = geometry.seat_report(lay, seat_id, _STATE["kit"])
    up = clearance(_blender(s["eye"]))
    rec = _with_recline(seat_id, lambda: clearance(_blender(s["eyeReclined"]))) if "eyeReclined" in s else None
    r["checks"]["clearance"] = {"value": up[0], "nearest": up[1], "reclined": rec[0] if rec else None,
                                "reclined_nearest": rec[1] if rec else None,
                                "pass": up[0] >= CLEARANCE and (rec is None or rec[0] >= CLEARANCE)}
    if not r["checks"]["clearance"]["pass"]:
        r["flags"].append("camera clearance")
    if path:
        fly = lay["flyIns"][seat_id]
        cp = {k: path_check(v) for k, v in fly.items()}
        r["checks"]["camera_path"] = {**cp, "pass": all(v["ok"] for v in cp.values())}
        if not r["checks"]["camera_path"]["pass"]:
            r["flags"].append("fly-in clearance")
    if lighting:
        lum = screen_luminance(s["eye"])
        r["checks"]["lighting"] = {**lum, "pass": all(lum[st]["pass"] for st in STATES)}
        for st in STATES:
            if not lum[st]["pass"]:
                r["flags"].append(f"screen {'too dark' if lum[st]['mean'] <= LUM_DARK else 'clipped'} ({st})")
    r["kit"] = _STATE["kit"]
    return r


CSV_COLS = ["seat", "row", "number", "category", "seatType", "kind", "c_mm", "c_reclined_mm", "vertical_deg",
            "horizontal_deg", "off_centre_deg", "walkway_m", "clearance_m", "clearance_reclined_m", "path_ok",
            "lum_preshow", "lum_trailers", "lum_film", "flags"]


def _row(r):
    c = r["checks"]
    lum = c.get("lighting", {})
    return [r["seat"], r["row"], r["number"], r["category"], r["seatType"], r["kind"], c["c_value"]["value"],
            c["c_value"]["reclined"], c["vertical_angle"]["value"], c["horizontal_angle"]["value"], c["off_centre"]["value"],
            c["footrest_walkway"]["value"], c["clearance"]["value"], c["clearance"]["reclined"],
            c.get("camera_path", {}).get("pass"), lum.get("pre-show", {}).get("mean"), lum.get("trailers", {}).get("mean"),
            lum.get("film", {}).get("mean"), "; ".join(r["flags"])]


def run(seats=None, render=False, lighting=True):
    import time
    t0 = time.time()
    lay = setup()
    ids = seats or [s["id"] for s in lay["seats"]]
    out = os.path.join(OUT, lay["venue"])
    os.makedirs(out, exist_ok=True)
    reports = []
    for n, sid in enumerate(ids):
        r = inspect_seat(sid, lighting=lighting)
        if render:
            r["renders"] = [os.path.relpath(f, ART).replace("\\", "/") for f in render_seat(sid, os.path.join(out, "renders"))]
        json.dump(r, open(os.path.join(out, f"{sid}.json"), "w"), indent=1)
        reports.append(r)
        print(f"[{n + 1}/{len(ids)}] {sid} flags: {', '.join(r['flags']) or '-'}", flush=True)
    if seats is None:
        flagged = {r["seat"]: r["flags"] for r in reports if r["flags"]}
        summary = {"venue": lay["venue"], "seats": len(reports), "kit": _STATE["kit"], "seconds": round(time.time() - t0),
                   "flag_counts": {f: sum(f in r["flags"] for r in reports) for f in sorted({f for r in reports for f in r["flags"]})},
                   "flagged": flagged, "reports": reports}
        json.dump(summary, open(os.path.join(out, "summary.json"), "w"), indent=1)
        with open(os.path.join(out, "summary.csv"), "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(CSV_COLS)
            for r in reports:
                w.writerow(_row(r))
        write_scores_file(reports, lay)
        print("@@SUMMARY " + json.dumps({k: v for k, v in summary.items() if k not in ("reports", "flagged")}), flush=True)
    return reports


if __name__ == "__main__" and "--" in sys.argv:
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--seat", action="append")
    ap.add_argument("--render", action="store_true")
    ap.add_argument("--no-lighting", action="store_true")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
    run(a.seat, a.render, not a.no_lighting)

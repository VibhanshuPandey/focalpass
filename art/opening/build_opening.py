"""The opening's rendered close-ups (spec docs/superpowers/specs/2026-12-03-opening-design.md, plan Task 3).

72 frames at 24 fps (0-3 s after the press), one timeline, two camera sets:
  shot 1  f1-48   reel: slider push on the feed reel; the reel slides on (seated f9) and spins up (f12)
  shot 2  f49-72  beam: the booth work light is off (near silence/dark f49-55), the lamp strikes at f56,
                  a cable-cam move along the beam out through the port, decelerating to rest exactly on
                  the live opening's first pose (layout export "opening.portPose"), while the exposure
                  ramps to a near-white bloom (peak at f72 = the seam).
Landscape 16:9 and portrait 1:2 are composed separately (portrait is not a crop).

Headless: python art/build.py --opening  (scene build + renders + ffmpeg encode into public/opening/).
"""
import json
import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
REPO = os.path.dirname(ART)
for p in (HERE, os.path.join(ART, "kit"), os.path.join(ART, "tools")):
    if p not in sys.path:
        sys.path.insert(0, p)
from booth import LAYOUT, VENUE, build_booth, to_blender  # noqa: E402

FPS = 24
FRAMES = 72
CUT = 49
STRIKE = 56
BLOOM_FROM = 60
PUSH = 0.12
PORT_VFOV = 40.0
ASPECTS = {"16x9": (1920, 1080), "portrait": (1080, 2160)}
OUT_FRAMES = os.path.join(ART, "out", "opening")
PUBLIC = os.path.join(REPO, "public", "opening")


def beats_ok(lay):
    """The Python side's frame numbers must agree with src/opening/timeline.ts (via the layout export)."""
    b = lay["opening"]["beats"]
    assert round(b["seam"] * FPS) == FRAMES, b
    assert round(b["reelRun"] * FPS) + 1 == CUT, b
    assert round(b["strike"] * FPS) + 1 in (STRIKE - 1, STRIKE, STRIKE + 1), b


def _key(obj, path, frame, value, index=-1, interp="BEZIER"):
    if index >= 0:
        getattr(obj, path)[index] = value
    else:
        setattr(obj, path, value)
    obj.keyframe_insert(path, index=index, frame=frame)


def _far_hall(venue):
    """The dark auditorium seen through the port: shell + the real screen (size and height from the venue)."""
    coll = bpy.data.collections.new("COL_OpeningHall")
    bpy.context.scene.collection.children.link(coll)
    hall, scr = venue["hall"], venue["screen"]
    w, back, ceil = hall["width"] / 2, hall["backZ"], hall["height"]
    shell = bpy.data.materials.new("M_OpHallShell")
    b = next(n for n in shell.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.02, 0.018, 0.02, 1)
    b.inputs["Roughness"].default_value = 0.95
    screen = bpy.data.materials.new("M_OpScreen")
    b = next(n for n in screen.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.8, 0.8, 0.82, 1)
    b.inputs["Roughness"].default_value = 0.9
    import booth
    booth._slab(coll, "OP_Floor", (-w, -1.5, -0.05), (w, back, 0.0), shell)
    booth._slab(coll, "OP_Ceiling", (-w, -1.5, ceil), (w, back, ceil + 0.1), shell)
    booth._slab(coll, "OP_WallL", (-w - 0.1, -1.5, 0), (-w, back, ceil), shell)
    booth._slab(coll, "OP_WallR", (w, -1.5, 0), (w + 0.1, back, ceil), shell)
    booth._slab(coll, "OP_ScreenWall", (-w, -1.6, 0), (w, -1.5, ceil), shell)
    booth._slab(coll, "OP_Screen", (-scr["width"] / 2, -0.05, scr["elevation"]),
                (scr["width"] / 2, 0.0, scr["elevation"] + scr["height"]), screen)
    return coll


def _world():
    sc = bpy.context.scene
    w = bpy.data.worlds.new("W_Opening")
    sc.world = w
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.003, 0.003, 0.004, 1)
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.0004         # the hall is nearly clear: the lit screen pops
    out = next(n for n in nt.nodes if n.type == "OUTPUT_WORLD")
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])


def _booth_haze(P):
    """Projection-booth haze (dust in the lamp's light): a volume box from the projector through the port
    and a few metres into the hall, so the beam reads as a shaft without greying the whole hall."""
    import booth
    m = bpy.data.materials.new("M_BoothHaze")
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == "BSDF_PRINCIPLED":
            nt.nodes.remove(n)
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.02
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    c = P["port_centre"]
    booth._slab(P["collection"], "OP_Haze", (c.x - 2.5, c.y - 4.0, c.z - 2.0), (c.x + 2.5, c.y + 2.5, c.z + 1.5), m)


def _area(name, loc, at, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def _lights(P):
    root = P["root"]
    W = root.matrix_world
    reel = W @ Vector((0.0, 0.40, 0.66))
    # booth work light: one warm practical above the operator side; switched off at the cut (show time)
    work = _area("OP_WorkLight", W @ Vector((0.9, 0.6, 1.5)), W @ Vector((0.05, 0.45, 0.35)), 140.0, 0.8, (1.0, 0.78, 0.55))
    _key(work.data, "energy", CUT - 1, 140.0)
    # low fill on the mechanism (bounce off the booth floor)
    fill = _area("OP_Fill", W @ Vector((1.0, 0.1, -0.6)), W @ Vector((0.1, 0.45, 0.0)), 25.0, 1.0, (1.0, 0.85, 0.7))
    _key(fill.data, "energy", CUT - 1, 25.0)
    _key(fill.data, "energy", CUT, 0.0)
    # the dark hall's faint spill through the port: silhouettes the lens and body edges in the dark beat
    _area("OP_PortSpill", W @ Vector((0.0, -0.45, 0.05)), W @ Vector((0.0, 0.6, 0.1)), 10.0, 0.8, (0.55, 0.62, 0.8))
    _key(work.data, "energy", CUT, 0.0)
    # cool rim from the port side so the reel's edge separates from the dark
    _area("OP_Rim", W @ Vector((-0.6, -0.5, 1.1)), reel, 25.0, 0.3, (0.65, 0.75, 1.0))
    # the lamp: a spot on the lens axis, strike at f56 with a short flicker, plus the lens glow
    sd = bpy.data.lights.new("OP_Beam", "SPOT")
    sd.spot_size, sd.spot_blend, sd.color = math.radians(24), 0.25, (1.0, 0.95, 0.86)
    sd.shadow_soft_size = 0.02
    beam = bpy.data.objects.new("OP_Beam", sd)
    bpy.context.scene.collection.objects.link(beam)
    beam.parent = root
    beam.location = (0, 0.02, 0)
    beam.rotation_euler = (math.radians(-90), 0, 0)       # spot looks down its -Z: Rx(-90) turns that to local -Y
    for f, e in ((STRIKE - 1, 0.0), (STRIKE, 40000.0), (STRIKE + 1, 18000.0), (STRIKE + 3, 30000.0), (FRAMES, 30000.0)):
        _key(sd, "energy", f, e)
    glow = P["lamp"].active_material
    b = next(n for n in glow.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    s = b.inputs["Emission Strength"]
    for f, e in ((STRIKE - 1, 0.0), (STRIKE, 80.0), (STRIKE + 1, 30.0), (STRIKE + 3, 60.0)):
        s.default_value = e
        s.keyframe_insert("default_value", frame=f)


def _cam(name, lens=None, vfov=None, aspect="16x9"):
    d = bpy.data.cameras.new(name)
    if vfov is not None:
        d.sensor_fit, d.sensor_height = "VERTICAL", 24.0
        d.lens = 12.0 / math.tan(math.radians(vfov) / 2)
    else:
        d.sensor_fit = "HORIZONTAL" if aspect == "16x9" else "VERTICAL"
        d.sensor_width = d.sensor_height = 36.0
        d.lens = lens
    d.clip_start = 0.02
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    return o


def _look(o, at, up=Vector((0, 0, 1))):
    o.rotation_euler = (Vector(at) - o.location).to_track_quat("-Z", "Y").to_euler()


def _ease(x):
    return x * x * (3 - 2 * x)


JOINED = False     # joined, the last 0.6 s stared at the booth wall in front of the lens; the cut to the dark beat (work light off) reads better
REVEAL = 34        # by this frame the whole projector (reel, body, lens, lamphouse) is in view
PULL_ACCEL = 1.4   # m/s^2: eased start and stop within a crane's limits (art/tools/camera_check.py "crane" 1.5)
REEL_SPAN = {"16x9": 0.70, "portrait": 0.72}   # reel diameter as a share of frame height / width at frame 1
END_OUT = {"16x9": 1.6, "portrait": 2.0}    # rest pose: metres out from the lens on the operator side
END_UP = {"16x9": 0.40, "portrait": 0.45}
AIM_UP = {"16x9": 0.12, "portrait": 0.0}     # 16:9 is short: lift the aim so the reel top stays in


def _bezier(p0, c1, c2, p1, t):
    u = 1 - t
    return p0 * u ** 3 + c1 * 3 * u * u * t + c2 * 3 * u * t * t + p1 * t ** 3


def _profile(length, frames, accel):
    """Distance along the path at each of frames+1 samples: from rest, accelerate, cruise, decelerate to
    rest (trapezoid), sized so it covers length exactly."""
    T = frames / FPS
    disc = (accel * T) ** 2 - 4 * accel * length
    assert disc >= 0, ("path too long for the rig", length)
    v = (accel * T - math.sqrt(disc)) / 2
    ta = v / accel
    out = []
    for i in range(frames + 1):
        t = i / FPS
        if t < ta:
            s = 0.5 * accel * t * t
        elif t > T - ta:
            r = T - t
            s = length - 0.5 * accel * r * r
        else:
            s = 0.5 * accel * ta * ta + v * (t - ta)
        out.append(s)
    return out


def _pull_back_shot(P, lay, aspect):
    """Shot 1 (spec 2026-12-04): the whole reel face-on, then one move that pulls back and swings round the
    operator side to a 3/4 view of the projector, at rest by the cut (same lens as the beam shot)."""
    import projector
    reel = P["feed_reel"].matrix_world.translation.copy()
    ax = (P["feed_reel"].matrix_world.to_3x3() @ Vector((1, 0, 0))).normalized()
    cam = _cam(f"CAM_Reel_{aspect}", vfov=PORT_VFOV)
    half = math.tan(math.radians(PORT_VFOV) / 2)
    w, h = ASPECTS[aspect]
    across = half if aspect == "16x9" else half * w / h          # half-extent of the frame the reel must fill
    d = (projector.REEL_R + 0.002) / (REEL_SPAN[aspect] * across)
    start = reel + ax * d
    lens = P["lens"].matrix_world.translation
    lamp = P["lamphouse"]
    lamp_c = lamp.matrix_world @ (sum((Vector(v) for v in lamp.bound_box), Vector()) / 8)
    body = (reel + lens + lamp_c) / 3 + Vector((0, 0, AIM_UP[aspect]))   # middle of reel, lens and lamphouse
    # rest: a 3/4 front view from the operator side, lens nearest, reel above, lamphouse receding
    end = lens + ax * END_OUT[aspect] + Vector((0, -0.14, END_UP[aspect]))
    c1 = start.lerp(end, 0.3) + ax * 0.12 - Vector((0, 0.0, 0.03))              # pull back from the reel
    c2 = start.lerp(end, 0.7) + ax * 0.12 + Vector((0, 0.05, 0.02))               # swing round toward the lens
    pts = [_bezier(start, c1, c2, end, i / 400) for i in range(401)]
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + (b - a).length)
    dist = _profile(acc[-1], CUT - 2, PULL_ACCEL)
    j = 0
    for f in range(1, CUT):
        s = dist[f - 1]
        while j < 399 and acc[j + 1] < s:
            j += 1
        k = (s - acc[j]) / max(1e-9, acc[j + 1] - acc[j])
        cam.location = pts[j].lerp(pts[j + 1], min(1.0, k))
        u = s / acc[-1]
        # look target: the reel, then the whole projector, then out down the beam
        tgt = reel.lerp(body, _ease(min(1.0, u / 0.8)))          # the reel, then the whole projector
        _look(cam, tgt)
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        foc = (reel - cam.location).length if u < 0.4 else (tgt - cam.location).length
        cam.data.dof.focus_distance = max(0.1, foc)
        cam.data.dof.keyframe_insert("focus_distance", frame=f)
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 4.0
    return cam


CREEP = 0.3        # m/s through the dark beat
ACCEL = 2.6        # m/s^2 from the strike on: under the 3.0 cable-cam limit (art/tools/camera_check.py) with the lift curve


def beam_profile():
    """Distance travelled at each frame CUT..FRAMES: a creep until the strike, then constant acceleration.
    The camera is still moving on the last frame; that frame is fully white (the bloom), and the live ride
    starts from rest under the same white, so the speed change is never seen."""
    out, s, v = [], 0.0, CREEP
    for f in range(CUT, FRAMES + 1):
        out.append(s)
        a = ACCEL if f >= STRIKE else 0.0
        s += v / FPS + 0.5 * a / FPS ** 2
        v += a / FPS
    return out


def _beam_shot(P, lay, aspect):
    """Shot 2: cable cam down the beam, from just above the lens out through the port to portPose."""
    pose = lay["opening"]["portPose"]
    end = Vector(to_blender(pose["position"]))
    aim = (Vector(to_blender(pose["target"])) - end).normalized()
    up = Vector((0, 0, 1))
    side = aim.cross(up).normalized()
    up = side.cross(aim).normalized()
    prof = beam_profile()
    total = prof[-1]
    lift = 0.16                           # starts above the lens barrel, settles onto the axis before the port
    cam = _cam(f"CAM_Beam_{aspect}", vfov=PORT_VFOV)
    for i, s in enumerate(prof):
        back = total - s
        cam.location = end - aim * back + up * (lift * (back / total) ** 3)
        _look(cam, cam.location + aim)
        cam.keyframe_insert("location", frame=CUT + i)
        cam.keyframe_insert("rotation_euler", frame=CUT + i)
    for fc in _fcurves(cam):
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
    return cam


def _fcurves(ob):
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    ad = ob.animation_data
    return action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves


def _exposure():
    vs = bpy.context.scene.view_settings
    for f, e in ((BLOOM_FROM, 0.0), (FRAMES, 2.5)):
        vs.exposure = e
        vs.keyframe_insert("exposure", frame=f)


def build_scene():
    """Builds the whole opening scene from an empty file. Returns the parts and cameras."""
    lay = json.load(open(LAYOUT))
    venue = json.load(open(VENUE))
    beats_ok(lay)
    sc = bpy.context.scene
    sc.render.fps, sc.frame_start, sc.frame_end = FPS, 1, FRAMES
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError as e:
        print(e)
    P = build_booth(lay)
    _far_hall(venue)
    _world()
    _booth_haze(P)
    _lights(P)
    _exposure()
    cams = {a: (_pull_back_shot(P, lay, a), _beam_shot(P, lay, a)) for a in ASPECTS}
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.5
    sc.eevee.volumetric_end = 40.0
    sc.eevee.volumetric_tile_size = "2"
    sc.eevee.volumetric_samples = 128
    sc.view_settings.look = "AgX - Medium High Contrast" if "AgX - Medium High Contrast" in [
        i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items] else "None"
    return {"parts": P, "cams": cams, "layout": lay}


def bind(cams, aspect):
    """Camera markers for one aspect: shot 1 from f1, shot 2 from the cut."""
    sc = bpy.context.scene
    sc.timeline_markers.clear()
    reel, beam = cams[aspect]
    m1 = sc.timeline_markers.new("reel", frame=1)
    m1.camera = reel
    m2 = sc.timeline_markers.new("beam", frame=CUT)
    m2.camera = beam
    w, h = ASPECTS[aspect]
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.camera = reel


def render(aspect, cams, frames=None, scale=100, samples=48):
    sc = bpy.context.scene
    bind(cams, aspect)
    sc.render.resolution_percentage = scale
    sc.eevee.taa_render_samples = samples
    sc.render.image_settings.file_format = "PNG"
    folder = os.path.join(OUT_FRAMES, f"frames_{aspect}")
    os.makedirs(folder, exist_ok=True)
    for f in frames or range(1, FRAMES + 1):
        sc.frame_set(f)
        sc.render.filepath = os.path.join(folder, f"f{f:04d}.png")
        bpy.ops.render.render(write_still=True)
    return folder


def encode(aspect, folder):
    os.makedirs(PUBLIC, exist_ok=True)
    pat = os.path.join(folder, "f%04d.png")
    base = os.path.join(PUBLIC, f"opening-{aspect}")
    # the bloom: fade to white from BLOOM_FROM, fully white on the last frame (the seam)
    st = (BLOOM_FROM - 1) / FPS
    d = (FRAMES - 1) / FPS - st
    common = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", pat, "-an",
              "-vf", f"fade=t=out:st={st:.4f}:d={d:.4f}:color=white"]
    subprocess.run(common + ["-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p",
                             "-movflags", "+faststart", base + ".mp4"], check=True)
    subprocess.run(common + ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", "-row-mt", "1", base + ".webm"], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(folder, "f0001.png"), "-c:v", "libwebp",
                    "-quality", "78", os.path.join(PUBLIC, f"poster-{aspect}.webp")], check=True)
    return {k: os.path.getsize(base + k) for k in (".mp4", ".webm")}


def main():
    r = build_scene()
    sizes = {}
    for a in ASPECTS:
        sizes[a] = encode(a, render(a, r["cams"]))
    print("@@SUMMARY " + json.dumps({"frames": FRAMES, "sizes": sizes}))


if __name__ == "__main__" and "--opening-main" in sys.argv:
    main()

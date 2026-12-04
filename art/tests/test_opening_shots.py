import json
import math
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
for p in (os.path.join(HERE, "..", "kit"), os.path.join(HERE, "..", "opening"), os.path.join(HERE, "..", "tools"), HERE):
    sys.path.insert(0, p)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import harness  # noqa: E402
import build_opening as B  # noqa: E402
import camera_check  # noqa: E402
from booth import to_blender  # noqa: E402

R = B.build_scene()
SC = bpy.context.scene
POSE = R["layout"]["opening"]["portPose"]
END = Vector(to_blender(POSE["position"]))
AIM = (Vector(to_blender(POSE["target"])) - END).normalized()


def test_timeline():
    assert (SC.render.fps, SC.frame_start, SC.frame_end) == (24, 1, 72)
    assert (B.CUT, B.STRIKE, B.FRAMES) == (49, 56, 72)


def test_last_frame_is_the_live_opening_pose():
    for a, (_reel, beam) in R["cams"].items():
        SC.frame_set(B.FRAMES)
        m = beam.matrix_world
        assert (m.translation - END).length < 0.001, (a, m.translation, END)
        look = (m.to_3x3() @ Vector((0, 0, -1))).normalized()
        assert math.degrees(look.angle(AIM)) < 0.1, a
        d = beam.data
        assert d.sensor_fit == "VERTICAL"
        vfov = math.degrees(2 * math.atan(d.sensor_height / 2 / d.lens))
        assert abs(vfov - POSE["fov"]) < 0.01, vfov


def test_cameras_move_like_rigs():
    for a, (reel, beam) in R["cams"].items():
        r1 = camera_check.run(reel.name, "crane", 1, B.CUT - 1, clearance=0.08, ignore=("OP_Haze",))
        assert r1["ok"], (a, r1)
        r2 = camera_check.run(beam.name, "cablecam", B.CUT, B.FRAMES, clearance=0.05, ignore=("OP_Haze",))
        assert r2["ok"], (a, r2)


def test_portrait_is_recomposed():
    l, p = R["cams"]["16x9"][0], R["cams"]["portrait"][0]
    SC.frame_set(1)
    assert (l.matrix_world.translation - p.matrix_world.translation).length > 0.1


def test_lamp_strikes_at_56():
    beam = bpy.data.lights["OP_Beam"]
    SC.frame_set(B.STRIKE - 1)
    assert beam.energy == 0
    SC.frame_set(B.STRIKE)
    assert beam.energy > 1000


def _ndc(cam, p):
    from bpy_extras.object_utils import world_to_camera_view
    return world_to_camera_view(SC, cam, p)


def test_reel_fills_frame_upright():
    import projector
    for a, (cam, _b) in R["cams"].items():
        B.bind(R["cams"], a)
        SC.frame_set(1)
        hub = R["parts"]["feed_reel"].matrix_world
        ax = (hub.to_3x3() @ Vector((1, 0, 0))).normalized()
        up = ax.orthogonal().normalized()
        side = ax.cross(up)
        pts = [_ndc(cam, hub.translation + (up * math.cos(t) + side * math.sin(t)) * projector.REEL_R)
               for t in [i * math.pi / 18 for i in range(36)]]
        xs, ys = [p.x for p in pts], [p.y for p in pts]
        assert min(xs) > 0.04 and max(xs) < 0.96 and min(ys) > 0.04 and max(ys) < 0.96, (a, xs, ys)
        span = max(ys) - min(ys) if a == "16x9" else max(xs) - min(xs)
        assert 0.55 <= span <= 0.85, (a, span)
        look = (cam.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
        assert math.degrees(look.angle(-ax)) < 20, a
        cam_up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
        roll = math.degrees(math.atan2(cam_up.cross(Vector((0, 0, 1))).dot(look), cam_up.z))
        assert abs(roll) < 2, (a, roll)


def test_projector_revealed_before_strike():
    for a, (cam, _b) in R["cams"].items():
        B.bind(R["cams"], a)
        SC.frame_set(B.REVEAL)
        # portrait is too narrow to hold the lamphouse too from inside the booth: reel, body and lens there
        for k in ("lens", "lamphouse", "feed_reel") if a == "16x9" else ("lens", "body", "feed_reel"):
            ob = R["parts"][k]
            c = ob.matrix_world @ (sum((Vector(v) for v in ob.bound_box), Vector()) / 8)
            p = _ndc(cam, c)
            assert 0 < p.x < 1 and 0 < p.y < 1 and p.z > 0, (a, k, p)


def test_whole_reel_stays_in_frame():
    import projector
    for a, (cam, _b) in R["cams"].items():
        B.bind(R["cams"], a)
        for f in range(1, B.CUT):
            SC.frame_set(f)
            hub = R["parts"]["feed_reel"].matrix_world
            ax = (hub.to_3x3() @ Vector((1, 0, 0))).normalized()
            up = ax.orthogonal().normalized()
            side = ax.cross(up)
            pts = [_ndc(cam, hub.translation + (up * math.cos(t) + side * math.sin(t)) * (projector.REEL_R + 0.002))
                   for t in [i * math.pi / 18 for i in range(36)]]
            assert all(0.0 <= p.x <= 1.0 and 0.0 <= p.y <= 1.0 for p in pts), (a, f)
        SC.frame_set(B.CUT - 1)
        lens = R["parts"]["lens"]
        c = lens.matrix_world @ (sum((Vector(v) for v in lens.bound_box), Vector()) / 8)
        p = _ndc(cam, c)
        assert 0.03 < p.x < 0.97 and 0.03 < p.y < 0.97, (a, "lens at rest", p)


def test_pull_back_joins_beam():
    if not B.JOINED:
        return
    for a, (pb, beam) in R["cams"].items():
        SC.frame_set(B.CUT - 2)
        p0 = pb.matrix_world.translation.copy()
        SC.frame_set(B.CUT - 1)
        p1 = pb.matrix_world.translation.copy()
        l1 = pb.matrix_world.to_3x3() @ Vector((0, 0, -1))
        SC.frame_set(B.CUT)
        p2 = beam.matrix_world.translation.copy()
        l2 = beam.matrix_world.to_3x3() @ Vector((0, 0, -1))
        assert (p2 - p1).length <= 2 * max((p1 - p0).length, 0.3 / 24), a
        assert math.degrees(l1.angle(l2)) <= 2.0, a
        assert abs(pb.data.lens - beam.data.lens) < 1e-3 and pb.data.sensor_fit == beam.data.sensor_fit, a   # no zoom pop


def _last_frame_luma(path):
    tmp = os.path.join(tempfile.mkdtemp(), "last.png")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-sseof", "-0.05", "-i", path, "-frames:v", "1", tmp], check=True)
    img = bpy.data.images.load(tmp)
    px = list(img.pixels)
    n = len(px) // 4
    return sum(0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2] for i in range(0, n, 97)) / len(range(0, n, 97))


def test_outputs():
    pub = B.PUBLIC
    for a in B.ASPECTS:
        for ext in (".mp4", ".webm"):
            f = os.path.join(pub, f"opening-{a}{ext}")
            assert os.path.exists(f), f
            assert os.path.getsize(f) <= 1.5 * 1024 * 1024, (f, os.path.getsize(f))
        poster = os.path.join(pub, f"poster-{a}.webp")
        assert os.path.exists(poster) and os.path.getsize(poster) <= 150 * 1024, poster
        assert _last_frame_luma(os.path.join(pub, f"opening-{a}.mp4")) >= 0.9, a


def test_title_card():
    f = os.path.join(B.REPO, "public", "pictures", "title.webp")
    assert os.path.exists(f), f
    assert os.path.getsize(f) <= 120 * 1024, os.path.getsize(f)
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", f], capture_output=True, text=True)
    w, h = (int(x) for x in r.stdout.strip().split(","))
    assert abs(w / h - 2.39) < 0.01, (w, h)


harness.run(globals())

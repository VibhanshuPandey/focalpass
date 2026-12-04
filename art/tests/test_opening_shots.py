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
OP = R["layout"]["opening"]
RIDE = OP["ride"]


def _cam_of(a):
    return R["cams"][a][0]


def _pos(cam, f):
    SC.frame_set(f)
    return cam.matrix_world.translation.copy()


def _look_dir(cam, f):
    SC.frame_set(f)
    return (cam.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()


def _ride_at(t):
    """Live ride sample (Blender coords) at t seconds, linear between the 30 fps export samples."""
    for s0, s1 in zip(RIDE, RIDE[1:]):
        if s0["t"] <= t <= s1["t"]:
            k = (t - s0["t"]) / (s1["t"] - s0["t"])
            return Vector(to_blender(s0["position"])).lerp(Vector(to_blender(s1["position"])), k)
    return Vector(to_blender(RIDE[-1]["position"]))


def test_timeline():
    assert (SC.render.fps, SC.frame_start, SC.frame_end) == (24, 1, 103)
    assert (B.SEAM_F, B.LIGHTS_OFF_F, B.STRIKE_F, B.PORT_IN_F) == (97, 49, 61, 87)
    assert all(len(c) == 1 for c in R["cams"].values())          # one unbroken shot per aspect


def test_seam_frame_is_the_port_pose():
    for a in R["cams"]:
        cam = _cam_of(a)
        assert (_pos(cam, B.SEAM_F) - END).length < 0.001, a
        assert math.degrees(_look_dir(cam, B.SEAM_F).angle(AIM)) < 0.1, a
        d = cam.data
        vfov = math.degrees(2 * math.atan(d.sensor_height / 2 / d.lens))
        assert d.sensor_fit == "VERTICAL" and abs(vfov - POSE["fov"]) < 0.01, (a, vfov)


def test_overlap_follows_the_live_ride():
    for a in R["cams"]:
        cam = _cam_of(a)
        for f in range(B.SEAM_F + 1, B.FRAMES + 1):
            p = _pos(cam, f)
            assert (p - _ride_at((f - B.SEAM_F) / 24)).length < 0.02, (a, f)


def test_arrives_at_port_moving():
    for a in R["cams"]:
        cam = _cam_of(a)
        v = (_pos(cam, B.SEAM_F) - _pos(cam, B.SEAM_F - 6)).length * 4      # 6 frames = 0.25 s
        assert abs(v - OP["startSpeed"]) / OP["startSpeed"] < 0.25, (a, v)
        d = (_pos(cam, B.SEAM_F) - _pos(cam, B.SEAM_F - 2)).normalized()
        assert math.degrees(d.angle(AIM)) < 5, a


def test_never_stops_after_the_reveal():
    for a in R["cams"]:
        cam = _cam_of(a)
        for f in range(40, B.FRAMES):
            v = (_pos(cam, f + 1) - _pos(cam, f)).length * 24
            assert v > 0.15, (a, f, v)


def test_no_wall_stare():
    """A wall may sweep through the middle of the frame during the swing, never hold it (< 6 frames, 0.25 s)."""
    for a in R["cams"]:
        cam = _cam_of(a)
        run = 0
        for f in range(40, B.SEAM_F + 1):
            o, d = _pos(cam, f), _look_dir(cam, f)
            deps = bpy.context.evaluated_depsgraph_get()
            hit, loc, _n, _i, obj, _m = SC.ray_cast(deps, o, d, distance=1.5)
            wall = hit and not obj.name.startswith(("SM_Proj", "SM_Reel", "OP_Haze"))
            run = run + 1 if wall else 0
            assert run < 6, (a, f, obj.name, round((loc - o).length, 2))


def test_lamp_strikes_at_61():
    beam = bpy.data.lights["OP_Beam"]
    SC.frame_set(B.STRIKE_F - 1)
    assert beam.energy == 0
    SC.frame_set(B.STRIKE_F)
    assert beam.energy > 1000


def test_work_light_off_at_49():
    work = bpy.data.lights["OP_WorkLight"]
    SC.frame_set(B.LIGHTS_OFF_F - 1)
    assert work.energy > 0
    SC.frame_set(B.LIGHTS_OFF_F)
    assert work.energy == 0


def test_cameras_move_like_rigs():
    for a in R["cams"]:
        cam = _cam_of(a)
        r1 = camera_check.run(cam.name, "crane", 1, 40, clearance=0.08, ignore=("OP_Haze",))
        assert r1["ok"], (a, r1)
        # the flight from the reveal through the port: an FPV-style drone move (owner chose fast flights; spec v3)
        r2 = camera_check.run(cam.name, "drone", 40, B.SEAM_F, clearance=0.05, ignore=("OP_Haze",))
        assert r2["ok"], (a, r2)


def test_hall_is_the_real_venue():
    coll = bpy.data.collections.get("COL_Vignette")
    assert coll is not None
    seats = [o for o in coll.objects if o.instance_type == "COLLECTION"]
    assert len(seats) > 200, len(seats)
    # the beam's way out is clear: lens -> port pose hits nothing solid
    deps = bpy.context.evaluated_depsgraph_get()
    lens = R["parts"]["lens"].matrix_world.translation
    d = END - lens
    hit, _l, _n, _i, obj, _m = SC.ray_cast(deps, lens + d.normalized() * 0.1, d.normalized(), distance=d.length - 0.1)   # past the lens hood
    assert not hit or obj.name == "OP_Haze", obj.name if hit else None


def test_portrait_is_recomposed():
    l, p = _cam_of("16x9"), _cam_of("portrait")
    SC.frame_set(1)
    assert (l.matrix_world.translation - p.matrix_world.translation).length > 0.1


def _ndc(cam, p):
    from bpy_extras.object_utils import world_to_camera_view
    return world_to_camera_view(SC, cam, p)


def test_reel_fills_frame_upright():
    import projector
    for a, (cam,) in R["cams"].items():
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
    for a, (cam,) in R["cams"].items():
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
    for a, (cam,) in R["cams"].items():
        B.bind(R["cams"], a)
        for f in range(1, 49):
            SC.frame_set(f)
            hub = R["parts"]["feed_reel"].matrix_world
            ax = (hub.to_3x3() @ Vector((1, 0, 0))).normalized()
            up = ax.orthogonal().normalized()
            side = ax.cross(up)
            pts = [_ndc(cam, hub.translation + (up * math.cos(t) + side * math.sin(t)) * (projector.REEL_R + 0.002))
                   for t in [i * math.pi / 18 for i in range(36)]]
            assert all(0.0 <= p.x <= 1.0 and 0.0 <= p.y <= 1.0 for p in pts), (a, f)
        SC.frame_set(48)
        lens = R["parts"]["lens"]
        c = lens.matrix_world @ (sum((Vector(v) for v in lens.bound_box), Vector()) / 8)
        p = _ndc(cam, c)
        assert 0.03 < p.x < 0.97 and 0.03 < p.y < 0.97, (a, "lens at rest", p)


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
        assert _last_frame_luma(os.path.join(pub, f"opening-{a}.mp4")) < 0.8, a      # no white wash any more


def test_title_card():
    f = os.path.join(B.REPO, "public", "pictures", "title.webp")
    assert os.path.exists(f), f
    assert os.path.getsize(f) <= 120 * 1024, os.path.getsize(f)
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", f], capture_output=True, text=True)
    w, h = (int(x) for x in r.stdout.strip().split(","))
    assert abs(w / h - 2.39) < 0.01, (w, h)


harness.run(globals())

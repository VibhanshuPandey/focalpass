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
VOLUMES = ("OP_Haze", "OP_HallBeam")        # the dust volumes: not geometry the camera can bump into or be blocked by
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
    assert (B.SEAM_F, B.LIGHTS_OFF_F, B.STRIKE_F, B.PORT_IN_F) == (97, 49, 61, 80)
    assert all(len(c) == 1 for c in R["cams"].values())          # one unbroken shot per aspect


def test_camera_euler_is_continuous():
    """Motion blur interpolates the camera's Euler angles between frames: a +180 to -180 flip about Z (plain
    to_euler() behind the port) smears the frame by 360 degrees (the arcs at the seam in the first v3 fixes render)."""
    for a in R["cams"]:
        cam = _cam_of(a)
        prev = None
        for f in range(1, B.FRAMES + 1):
            SC.frame_set(f)
            e = cam.rotation_euler.copy()
            if prev is not None:
                assert max(abs(e[i] - prev[i]) for i in range(3)) < math.radians(30), (a, f, [math.degrees(x) for x in prev], [math.degrees(x) for x in e])
            prev = e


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
            wall = hit and not obj.name.startswith(("SM_Proj", "SM_Reel") + VOLUMES)
            run = run + 1 if wall else 0
            assert run < 6, (a, f, obj.name, round((loc - o).length, 2))


def _cross_t(cam, y_plane):
    """Time (s) the camera crosses the plane y = y_plane (heading to the hall: y falls), linear between frames."""
    prev = _pos(cam, 1)
    for f in range(2, B.FRAMES + 1):
        p = _pos(cam, f)
        if prev.y >= y_plane >= p.y:
            return ((f - 2) + (prev.y - y_plane) / max(1e-9, prev.y - p.y)) / 24
        prev = p
    raise AssertionError("camera never crosses y=%s" % y_plane)


def test_port_pass_coincides_with_the_bars_opening():
    """v3 fixes 1: the camera goes through the wall as the letterbox bars open (not 0.6 s before them)."""
    bars = OP["bars"]
    for a in R["cams"]:
        cam = _cam_of(a)
        t_in = _cross_t(cam, R["parts"]["port_plane_y"])          # booth face of the wall
        t_out = _cross_t(cam, R["parts"]["port_centre"].y)        # hall face
        assert 0.15 < t_out - t_in < 0.6, (a, t_in, t_out)
        assert abs((t_in + t_out) / 2 - (bars["from"] + bars["to"]) / 2) <= 0.12, (a, t_in, t_out, bars)
        assert bars["from"] - 0.1 <= t_in and t_out <= bars["to"], (a, t_in, t_out, bars)


def _visible(cam, p, region, min_z=0.05):
    """p is in the visible window region (NDC, y up) and not hidden behind a wall (the haze box does not block)."""
    ndc = _ndc(cam, p)
    x0, x1, y0, y1 = region
    if ndc.z < min_z or not (x0 < ndc.x < x1 and y0 < ndc.y < y1):
        return False
    o = cam.matrix_world.translation
    d = p - o
    deps = bpy.context.evaluated_depsgraph_get()
    dist, start = d.length, o.copy()
    for _ in range(4):
        hit, loc, _n, _i, obj, _m = SC.ray_cast(deps, start, d.normalized(), distance=dist - 0.02)
        if not hit:
            return True
        if not obj.name.startswith(VOLUMES + ("SM_Proj_Lens",)):          # haze is a volume, the lens barrel is what we look at
            return False
        left = dist - (loc - start).length - 0.001
        start, dist = loc + d.normalized() * 0.001, left
        if left <= 0.02:
            return True
    return True


def _beam_pts(max_d=4.0, step=0.1):
    lens = R["parts"]["lens"].matrix_world.translation
    aim = (R["parts"]["root"].matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    return [lens + aim * (0.08 + i * step) for i in range(int(max_d / step))]


def test_beam_stays_in_frame_from_the_strike_to_the_port():
    """v3 fixes 1: from the strike (2.5 s) to the seam the shaft is in the visible window every frame
    (letterboxed, on 16:10 and 16:9), and the lens is in it for most of the half second after the strike: the
    camera follows the light, the light never leaves the shot."""
    pts = _beam_pts()
    for a in R["cams"]:
        cam = _cam_of(a)
        region = B.window_region(a)
        need = {"16x9": 4, "portrait": 1}[a]                # 0.4 m of shaft (portrait's window is only 20 deg wide: it must cross it)
        for f in range(B.STRIKE_F, B.SEAM_F + 1):
            SC.frame_set(f)
            n = sum(1 for p in pts if _visible(cam, p, region))
            assert n >= need, (a, f, round((f - 1) / 24, 2), n)
        if a == "16x9":
            lens = R["parts"]["lens"]
            c = lens.matrix_world.translation + _beam_pts()[0] - lens.matrix_world.translation + Vector((0, 0, 0))   # front of the lens
            seen = 0
            for f in range(B.STRIKE_F, B.STRIKE_F + 13):
                SC.frame_set(f)
                seen += _visible(cam, c, region)
            assert seen >= 6, ("the lens is in shot for only", seen, "of the first 13 frames after the strike")


def test_beam_clears_the_port_and_is_soft():
    """v3 fixes 2: the spot's cone passes through the port without touching its edges (a 14 deg cone lit the
    port's top edge: the hotspot), and its edge is a soft falloff, not a cone."""
    sd = bpy.data.lights["OP_Beam"]
    assert abs(math.degrees(sd.spot_size) - B.BEAM_SPOT_DEG) < 1e-6
    assert sd.spot_blend >= 0.8, sd.spot_blend
    root = R["parts"]["root"]
    o = R["parts"]["lens"].matrix_world.translation
    ax = (root.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    half = sd.spot_size / 2
    import booth
    c = R["parts"]["port_centre"]
    for plane_y in (R["parts"]["port_plane_y"], c.y):                     # the booth face and the hall face of the wall
        t = (plane_y - o.y) / ax.y
        centre = o + ax * t
        r = t * math.tan(half)
        assert abs(centre.x - c.x) + r < booth.PORT_W / 2 - 0.05, (plane_y, centre.x, r)
        assert abs(centre.z - c.z) + r < booth.PORT_H / 2 - 0.005, (plane_y, centre.z - c.z, r)


def test_haze_is_dusty_and_brightest_at_the_lens():
    haze = bpy.data.materials["M_BoothHaze"]
    assert any(n.type == "TEX_NOISE" for n in haze.node_tree.nodes), "no dust texture in the shaft"
    mr = [n for n in haze.node_tree.nodes if n.type == "MAP_RANGE" and n.inputs["To Max"].default_value > 0.02]
    assert mr and mr[0].inputs["To Max"].default_value > 2.5 * mr[0].inputs["To Min"].default_value, "haze not denser at the lens than at the port"
    hall = bpy.data.materials["M_HallBeam"]
    assert any(n.type == "TEX_NOISE" for n in hall.node_tree.nodes)
    # the dust drifts: the noise's W is driven by the frame
    noise = next(n for n in haze.node_tree.nodes if n.type == "TEX_NOISE")
    assert any(d.data_path.endswith('inputs[2].default_value') or "default_value" in d.data_path for d in haze.node_tree.animation_data.drivers), "dust does not drift"


def test_beam_carries_on_past_the_port_into_the_hall_only_as_a_volume():
    """v3 fixes 3: the render's beam continues past the port as a faint shaft; the projector spot lights the booth
    and that volume, never the hall (seats, screen), and the shaft is a cone from the port to short of the screen."""
    ob = bpy.data.objects["OP_HallBeam"]
    sd = bpy.data.objects["OP_Beam"]
    recv = sd.light_linking.receiver_collection
    names = {o.name for o in recv.all_objects}
    assert "OP_HallBeam" in names and "OP_Haze" in names, names
    assert "VG_Screen" not in names and not any(n.startswith(("VG_", "SM_Seat")) for n in names), [n for n in names if n.startswith("VG_")][:5]
    vols = [n for n in ob.data.materials[0].node_tree.nodes if n.type == "PRINCIPLED_VOLUME"]
    assert vols, "the hall beam must be a volume"
    assert not ob.data.materials[0].node_tree.nodes["Material Output"].inputs["Surface"].is_linked   # no surface: it casts and blocks nothing
    zlo, zhi = min(v[2] for v in ob.bound_box), max(v[2] for v in ob.bound_box)        # the cone's axis is its local Z
    mouth, end = ob.matrix_world @ Vector((0, 0, zlo)), ob.matrix_world @ Vector((0, 0, zhi))
    c = R["parts"]["port_centre"]
    assert abs(mouth.y - c.y) < 0.02, (mouth.y, c.y)                     # starts at the hall face of the wall
    screen = Vector(to_blender(OP["portPose"]["target"]))
    assert abs((end - screen).length - 0.6) < 0.02, (end, screen)        # ends 0.6 m short of the screen centre
    ys = [(ob.matrix_world @ Vector(v)).y for v in ob.bound_box]
    zs = [(ob.matrix_world @ Vector(v)).x for v in ob.bound_box]
    assert max(zs) - min(zs) < 9, (min(zs), max(zs))                    # a 10 degree cone from 2 m: a few metres wide at the screen
    # the haze box stays in the booth (it ends at the wall's hall face) and the hall beam is fainter than the booth's at the port
    hz = bpy.data.objects["OP_Haze"]
    assert min((hz.matrix_world @ Vector(v)).y for v in hz.bound_box) >= c.y


def test_leaks_glow_softly_and_the_film_has_bloom():
    """v3 fixes 2: the lamphouse leaks are no longer blown-out white outlines: lower emission, soft spill
    light onto the enamel, and a compositor bloom round anything that is still bright."""
    import projector
    assert max(projector.LEAK_LEVELS) <= 8.0, projector.LEAK_LEVELS
    for name in ("OP_LeakSpillDoor", "OP_LeakSpillTop"):
        lt = bpy.data.lights[name]
        SC.frame_set(B.STRIKE_F - 1)
        assert lt.energy == 0
        SC.frame_set(B.STRIKE_F + 2)
        assert lt.energy > 0 and lt.size >= 0.4, (name, lt.energy, lt.size)
    ng = SC.compositing_node_group
    assert ng is not None and any(n.bl_idname == "CompositorNodeGlare" for n in ng.nodes), "no bloom"
    assert SC.render.use_compositing


def test_hall_exposure_eases_down_through_the_port():
    """v3 fixes: the render's hall is a little brighter than the live hall (the seam luma test), so the exposure
    eases down by HALL_EV through the wall; the booth shots (before the camera reaches the port) are untouched."""
    vs = SC.view_settings
    SC.frame_set(B.PORT_IN_F)
    assert abs(vs.exposure) < 1e-6
    SC.frame_set(B.SEAM_F)
    assert abs(vs.exposure - B.HALL_EV["16x9"]) < 1e-6 and -0.6 <= vs.exposure <= -0.2, vs.exposure
    B._hall_exposure("portrait")                      # render() keys each aspect's own level
    SC.frame_set(B.SEAM_F)
    assert abs(vs.exposure - B.HALL_EV["portrait"]) < 1e-6 and -0.6 <= vs.exposure <= 0.6, vs.exposure
    B._hall_exposure("16x9")
    SC.frame_set(1)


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
    """v3 fixes 4a: the reel pull-back is a crane move (<= 1.5 m/s^2); the swing round the projector onto the
    beam and out through the port is a cable / long-arm move, <= 2 m/s^2 (it was drone class, ~4 m/s^2)."""
    for a in R["cams"]:
        cam = _cam_of(a)
        r1 = camera_check.run(cam.name, "crane", 1, 40, clearance=0.08, ignore=VOLUMES)
        assert r1["ok"], (a, r1)
        r2 = camera_check.run(cam.name, "swing", 40, B.SEAM_F, clearance=0.05, ignore=VOLUMES)
        assert r2["ok"], (a, r2)


def _peak(vals, f_from):
    i = max(range(f_from, len(vals)), key=lambda k: vals[k])
    return vals[i], i + 1


def test_swing_peak_acceleration_is_at_most_2():
    """Measured the way camera_check does (second difference at 24 fps) from the reveal to the seam, and no
    corner: no frame's acceleration is more than 0.9 m/s^2 off both neighbours'."""
    for a in R["cams"]:
        cam = _cam_of(a)
        pos = [_pos(cam, f) for f in range(1, B.SEAM_F + 1)]
        acc = [((pos[i + 1] - pos[i]) - (pos[i] - pos[i - 1])).length * 576 for i in range(1, len(pos) - 1)]
        peak, at = _peak(acc, 28)
        assert peak <= 2.0, (a, peak, at)
        for i in range(30, len(acc) - 1):
            assert abs(acc[i] - (acc[i - 1] + acc[i + 1]) / 2) < 0.9, (a, i + 2, acc[i - 1:i + 2])


def test_look_swings_smoothly():
    """The pan from the lens round to the shaft is eased: at most 300 deg/s (a brisk whip that lands as the camera enters the port, owner chose this over a longer film 2026-12-06) and no jerk (angular
    velocity changes by < 1000 deg/s^2), so it reads as a swing, not a whip."""
    for a in R["cams"]:
        cam = _cam_of(a)
        d = [_look_dir(cam, f) for f in range(1, B.SEAM_F + 1)]
        w = [math.degrees(d[i].angle(d[i - 1])) * 24 for i in range(1, len(d))]
        assert max(w) <= 300, (a, max(w), w.index(max(w)) + 2)
        assert max(abs(w[i] - w[i - 1]) * 24 for i in range(1, len(w))) <= 1000, a


def test_looks_down_the_beam_through_the_port():
    """2026-12-06: the turn lands before the wall, so the port pass is a push down the beam, not a pan past the side wall."""
    aim = (R["parts"]["root"].matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    for a in R["cams"]:
        cam = _cam_of(a)
        for f in range(B.PORT_IN_F, B.SEAM_F + 1):
            off = math.degrees(_look_dir(cam, f).angle(aim))
            assert off <= 8.0, (a, f, off)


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
    assert not hit or obj.name in VOLUMES, obj.name if hit else None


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


def test_reel_fits_the_letterbox():
    """v3 fixes 4b: on landscape the film sits in a 2.39:1 band; the whole reel is inside it at the start of
    shot 1, on a 16:9 window and on a 16:10 laptop (where 2.39 clipped the reel at 2.39 with the old framing)."""
    import projector
    cam = _cam_of("16x9")
    B.bind(R["cams"], "16x9")
    SC.frame_set(1)
    hub = R["parts"]["feed_reel"].matrix_world
    ax = (hub.to_3x3() @ Vector((1, 0, 0))).normalized()
    up = ax.orthogonal().normalized()
    side = ax.cross(up)
    pts = [_ndc(cam, hub.translation + (up * math.cos(t) + side * math.sin(t)) * (projector.REEL_R + 0.002)) for t in [i * math.pi / 36 for i in range(72)]]
    assert B.LETTERBOX == 2.39
    for win in (16 / 9, 1.6):
        x0, x1, y0, y1 = B.window_region("16x9", win)
        for p in pts:
            assert x0 + 0.02 < p.x < x1 - 0.02 and y0 + 0.02 < p.y < y1 - 0.02, (round(win, 2), (x0, x1, y0, y1), tuple(p))
    # and it is still the hero of the frame (not a speck)
    span = max(p.y for p in pts) - min(p.y for p in pts)
    assert 0.5 <= span <= 0.66, span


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
        # the reel is the hero until the camera starts closing in on the projector (v3 fixes: the swing starts earlier
        # and the camera leaves the reel's plane from ~f41: 16:9 keeps the whole reel to f43, portrait's narrow
        # window to f26)
        for f in range(1, {"16x9": 44, "portrait": 27}[a]):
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

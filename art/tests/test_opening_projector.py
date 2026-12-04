import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "kit"))
sys.path.insert(0, os.path.join(HERE, "..", "opening"))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import harness  # noqa: E402
from booth import LAYOUT, build_booth, to_blender  # noqa: E402

LAY = json.load(open(LAYOUT))
P = build_booth(LAY)
POSE = LAY["opening"]["portPose"]
PORT = Vector(to_blender(POSE["position"]))
AIM = (Vector(to_blender(POSE["target"])) - PORT).normalized()
KEYS = ["body", "lamphouse", "lens", "spindle", "feed_reel", "takeup_reel", "film_path", "gate"]


def _axis(ob):
    return (ob.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()


def test_parts_exist():
    for k in KEYS:
        assert k in P and P[k] is not None and P[k].name in bpy.data.objects, k


def test_reel_mounted_from_frame_1():
    reel = P["feed_reel"]
    for f in (1, 24, 72):
        bpy.context.scene.frame_set(f)
        assert (reel.matrix_world.translation - P["spindle"].matrix_world.translation).length < 0.002, f


def test_reel_spin_speed():
    import projector
    sc, reel = bpy.context.scene, P["feed_reel"]
    sc.frame_set(1)
    a1 = reel.rotation_euler.x
    sc.frame_set(projector.SPIN_FROM)
    a2 = reel.rotation_euler.x
    assert abs(a2 - a1) < 1e-6                      # still on the poster frame
    sc.frame_set(24)
    a = reel.rotation_euler.x
    sc.frame_set(48)
    b = reel.rotation_euler.x
    rev_s = abs(b - a) / (2 * math.pi)             # 24 frames = 1 s
    assert 0.6 <= rev_s <= 1.0, rev_s
    assert rev_s * projector.WINDOWS < 12, rev_s    # no wagon-wheel strobe at 24 fps


def test_flange_has_windows():
    import projector
    sc = bpy.context.scene
    sc.frame_set(1)
    deps = bpy.context.evaluated_depsgraph_get()
    flanges = P["feed_flanges"]
    assert len(flanges) == 2
    for fl in flanges:
        m = fl.matrix_world
        xs = [v.co.x for v in fl.data.vertices]
        x_out = max(xs) if sum(xs) > 0 else min(xs)          # the flange's outer face, local X
        n = m.to_3x3() @ Vector((1.0 if x_out > 0 else -1.0, 0, 0))
        hits = []
        for i in range(72):
            a = i * 2 * math.pi / 72
            p = m @ Vector((x_out, 0.11 * math.cos(a), 0.11 * math.sin(a)))
            o = p + n * 0.05
            hit, _loc, _n, _i, obj, _m = sc.ray_cast(deps, o, -n, distance=0.06)
            hits.append(bool(hit and obj == fl))
        runs = sum(1 for i in range(72) if not hits[i] and hits[i - 1])
        assert runs == projector.WINDOWS, (fl.name, runs)


def test_pack_fills_the_windows():
    import projector
    # the window ends must show film, not the pack's edge (it read as torn metal on the poster)
    assert projector.PACK_R >= projector.WIN_OUT[0] + projector.WIN_OUT[1] + 0.002, projector.PACK_R
    assert projector.PACK_R < projector.REEL_R - 0.006


def test_reels_turn_with_the_film():
    sc, root = bpy.context.scene, P["root"]
    fwd = (root.matrix_world.to_3x3() @ Vector((0, 1, 0))).normalized()
    import projector

    up = (root.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()

    def surface_motion(reel, offset):
        """How the material point sitting at hub + offset (world, projector frame) on frame 30 moves by 31."""
        sc.frame_set(30)
        at = reel.matrix_world.translation + offset
        local = reel.matrix_world.inverted() @ at
        sc.frame_set(31)
        return (reel.matrix_world @ local) - at
    # feed: film leaves the bottom of the pack toward the mechanism (+Y): bottom surface moves +Y
    assert surface_motion(P["feed_reel"], -up * projector.PACK_R).dot(fwd) > 0
    # take-up: film arrives at the top from +Y and winds in: top surface moves -Y
    assert surface_motion(P["takeup_reel"], up * projector.TAKEUP_PACK).dot(fwd) < 0


def test_flange_is_brushed_not_chrome():
    alu = bpy.data.materials["M_ReelAlu"]
    mr = [n for n in alu.node_tree.nodes if n.type == "MAP_RANGE"]
    assert mr and mr[0].inputs["To Min"].default_value >= 0.3, "flange too glossy (reads as chrome)"


def test_reel_materials_read_real():
    alu = bpy.data.materials["M_ReelAlu"]
    b = next(n for n in alu.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    assert b.inputs["Anisotropic"].default_value >= 0.3        # brushed
    film = bpy.data.materials["M_FilmStock"]
    assert any(n.type == "TEX_WAVE" for n in film.node_tree.nodes)   # wound layers


def test_lens_on_the_beam():
    lens = P["lens"]
    o = lens.matrix_world.translation
    d = _axis(lens)
    ang = math.degrees(d.angle(AIM))
    assert ang < 1.0, ang
    # the lens axis passes through the live opening's first camera position
    t = (PORT - o).dot(d)
    miss = (o + d * t - PORT).length
    assert t > 0 and miss < 0.01, (t, miss)


def test_beam_crosses_the_port_opening():
    lens = P["lens"]
    o, d = lens.matrix_world.translation, _axis(lens)
    wall_y = P["port_plane_y"]
    t = (wall_y - o.y) / d.y
    hit = o + d * t
    c = P["port_centre"]
    assert abs(hit.x - c.x) < 0.5 and abs(hit.z - c.z) < 0.2, (hit, c)


def test_no_brand_names():
    bad = re.compile(r"christie|barco|kinoton|imax|nec|sony|cinemeccanica|simplex|century|bauer", re.I)
    names = [o.name for o in bpy.data.objects] + [m.name for m in bpy.data.materials]
    hits = [n for n in names if bad.search(n)]
    assert not hits, hits
    texts = [o for o in bpy.data.objects if o.type == "FONT"]
    assert not texts, [o.name for o in texts]


def test_lamphouse_leaks_light_on_strike():
    leaks = P.get("leaks") or []
    assert leaks, "no light leaks"
    sc = bpy.context.scene
    m = leaks[0].active_material
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    sc.frame_set(60)
    assert b.inputs["Emission Strength"].default_value == 0
    sc.frame_set(62)
    assert b.inputs["Emission Strength"].default_value > 0


def test_lamp_starts_dark():
    lamp = P["lamp"]
    m = lamp.active_material
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    assert b.inputs["Emission Strength"].default_value == 0.0


harness.run(globals())

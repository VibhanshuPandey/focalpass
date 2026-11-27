import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import harness  # noqa: E402
from common import tris, vendor, world_bbox  # noqa: E402
from seat_recliner import back_angle, build_recliner, eye_point, hinges, pose_recliner  # noqa: E402

R = build_recliner()
O = bpy.data.objects
MESHES = ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Footrest", "SM_Recliner_Glow",
          "SM_Recliner_Linkage"]


def _world_bvh(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    verts = [ob.matrix_world @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys)


def test_parts_and_origins():
    for n in MESHES + ["EMPTY_Eye"]:
        assert n in O, n
    h = hinges()
    for part, key in (("SM_Recliner_Back", "back"), ("SM_Recliner_Footrest", "footrest")):
        loc = O[part].matrix_world.translation
        assert all(abs(loc[i] - h[key][i]) < 1e-5 for i in range(3)), (part, tuple(loc), h[key])


def test_tri_budget():
    total = sum(tris(O[n]) for n in MESHES)
    assert total <= 4000, total


def test_upright_eye():
    pose_recliner(0)
    assert abs(eye_point(0)[2] - 1.12) <= 0.03, eye_point(0)


def test_reclined_eye():
    e0, e1 = eye_point(0), eye_point(1)
    assert abs(e1[2] - 0.95) <= 0.04, e1
    assert abs((e1[1] - e0[1]) - 0.30) <= 0.05, (e0, e1)
    pose_recliner(0)


def test_back_angles():
    pose_recliner(0)
    assert abs(back_angle() - 100) <= 2, back_angle()
    pose_recliner(1)
    assert abs(back_angle() - 150) <= 2, back_angle()
    pose_recliner(0)


def test_footrest_reach():
    pose_recliner(0)
    base_lo, _ = world_bbox([O["SM_Recliner_Base"]])
    pose_recliner(1)
    foot_lo, _ = world_bbox([O["SM_Recliner_Footrest"]])
    pose_recliner(0)
    reach = base_lo[1] - foot_lo[1]
    assert abs(reach - 0.50) <= 0.03, reach


def test_no_intersection():
    for t in (0, 0.25, 0.5, 0.75, 1):
        pose_recliner(t)
        base = _world_bvh(O["SM_Recliner_Base"])
        for part in ("SM_Recliner_Back", "SM_Recliner_Footrest"):
            hits = base.overlap(_world_bvh(O[part]))
            assert not hits, (t, part, len(hits))
    pose_recliner(0)


def test_qa_clean():
    pose_recliner(0)
    res = vendor("qa_check").run(objects=MESHES, profile="game")
    assert res["pass"] and not res["errors"], res["errors"]


def test_rebuild_idempotent():
    n = (len(O), len(bpy.data.meshes), len(bpy.data.materials))
    build_recliner()
    assert (len(O), len(bpy.data.meshes), len(bpy.data.materials)) == n
    dup = [i.name for c in (O, bpy.data.meshes, bpy.data.materials) for i in c if ".00" in i.name]
    assert not dup, dup


harness.run(globals())

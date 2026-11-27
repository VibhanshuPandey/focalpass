import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
from common import tris, vendor  # noqa: E402
from hall_modules import MODULES, build_hall  # noqa: E402

R = build_hall()
O = bpy.data.objects
NAMES = ["SM_WallPanel", "SM_CoveStrip", "SM_StepLight", "SM_MaskCurtain", "SM_Speaker", "SM_ExitSign",
         "SM_HandRail", "SM_StairRail", "SM_RailLevel", "SM_RailPost", "SM_ProjectionPort", "SM_StageSegment", "SM_BaffleSegment",
         "SM_MaskTrack", "SM_CeilingCloud", "SM_AirGrille", "SM_RowMarker", "SM_ExitDoor"]


def _local_bounds(ob):
    vs = [v.co for v in ob.data.vertices]
    return [min(v[i] for v in vs) for i in range(3)], [max(v[i] for v in vs) for i in range(3)]


def test_modules_exist():
    assert sorted(MODULES) == sorted(NAMES)
    for n in NAMES:
        assert n in O and O[n].users_collection[0].name == "COL_Hall", n
    assert sorted(R["objects"]) == sorted(NAMES)


def test_tri_caps():
    over = {n: tris(O[n]) for n in NAMES if tris(O[n]) > 1000}
    assert not over, over


def test_mount_origins():
    lo, hi = _local_bounds(O["SM_WallPanel"])
    assert abs(hi[1]) < 1e-4 and abs(lo[2]) < 1e-4 and abs(lo[0] + hi[0]) < 1e-4, (lo, hi)
    assert abs((hi[0] - lo[0]) - 1.2) < 0.01 and abs((hi[2] - lo[2]) - 3.0) < 0.01, (lo, hi)
    lo, hi = _local_bounds(O["SM_StepLight"])
    assert abs(hi[1]) < 1e-4 and abs(lo[0] + hi[0]) < 1e-4, (lo, hi)
    # stage: origin at floor, front edge centre; platform runs back (+Y), fascia faces -Y
    lo, hi = _local_bounds(O["SM_StageSegment"])
    assert abs(lo[2]) < 1e-4 and abs(lo[1]) < 0.02 and abs(lo[0] + hi[0]) < 1e-4 and abs((hi[0] - lo[0]) - 2.0) < 0.01, (lo, hi)
    # ceiling cloud: origin at its ceiling mount (top centre), hangs below
    lo, hi = _local_bounds(O["SM_CeilingCloud"])
    assert abs(hi[2]) < 1e-4 and lo[2] < -0.2 and abs(lo[0] + hi[0]) < 1e-4, (lo, hi)
    for n in ("SM_Speaker", "SM_ExitSign", "SM_CoveStrip", "SM_ProjectionPort", "SM_BaffleSegment", "SM_AirGrille",
              "SM_RowMarker", "SM_MaskTrack", "SM_ExitDoor"):
        lo, hi = _local_bounds(O[n])
        assert abs(hi[1]) < 1e-4, (n, lo, hi)   # back face on the wall plane (y = 0)


def test_stair_rail_geometry():
    from common import DIMS
    s = DIMS["stair"]
    for name, rise in (("SM_StairRail", s["rise"]), ("SM_RailLevel", 0.0)):
        vs = [v.co for v in O[name].data.vertices]
        near = max(v.z for v in vs if abs(v.y) < 0.02)
        far = max(v.z for v in vs if abs(v.y - s["tread"]) < 0.02)
        assert abs(near - s["rail_height"]) < 0.02, (name, near)          # rail top above the nosing line
        assert abs(far - (s["rail_height"] + rise)) < 0.02, (name, far)   # one tread later, one riser up
        assert min(v.z for v in vs) > 0.8, name                            # no post in the piece
    lo, hi = _local_bounds(O["SM_RailPost"])
    assert abs(lo[2]) < 1e-4 and abs(hi[2] - (s["rail_height"] - 0.022)) < 0.01, (lo, hi)


def test_emissive():
    for n in ("SM_CoveStrip", "SM_StepLight", "SM_ExitSign", "SM_RowMarker", "SM_CeilingCloud", "SM_StageSegment"):
        strengths = []
        for s in O[n].material_slots:
            b = next(x for x in s.material.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
            strengths.append(b.inputs["Emission Strength"].default_value)
        assert max(strengths) > 0, (n, strengths)


def test_qa_clean():
    qa = vendor("qa_check")
    for n in NAMES:
        res = qa.run(objects=[n], profile="game")
        assert res["pass"] and not res["errors"], (n, res["errors"])


def test_rebuild_idempotent():
    n = (len(O), len(bpy.data.meshes), len(bpy.data.materials))
    build_hall()
    assert (len(O), len(bpy.data.meshes), len(bpy.data.materials)) == n
    dup = [i.name for c in (O, bpy.data.meshes, bpy.data.materials) for i in c if ".00" in i.name]
    assert not dup, dup


harness.run(globals())

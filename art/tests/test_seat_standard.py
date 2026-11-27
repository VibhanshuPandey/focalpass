import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
from common import tris, vendor, world_bbox  # noqa: E402
from seat_standard import build_standard  # noqa: E402

R = build_standard()
O = bpy.data.objects


def test_tri_budget():
    total = sum(tris(O[n]) for n in R["objects"])
    assert total <= 2500, total
    assert R["tris"] == total


def test_fits_spacing():
    lo, hi = world_bbox([O["SM_SeatStd_Shell"], O["SM_SeatStd_ArmL"]])
    assert hi[0] - lo[0] <= 0.55, hi[0] - lo[0]


def test_heights():
    _, hi = world_bbox([O["SM_SeatStd_Shell"]])
    assert abs(hi[2] - 1.05) <= 0.03, hi[2]
    _, chi = world_bbox([O["SM_SeatStd_Cushion"]])
    assert abs(chi[2] - 0.45) <= 0.03, chi[2]


def test_faces_minus_y():
    clo, _ = world_bbox([O["SM_SeatStd_Cushion"]])
    _, shi = world_bbox([O["SM_SeatStd_Shell"]])
    assert clo[1] < shi[1]
    assert clo[1] < 0 < shi[1]


def test_qa_clean():
    res = vendor("qa_check").run(objects=R["objects"], profile="game")
    assert res["pass"] and not res["errors"], res["errors"]


def test_rebuild_idempotent():
    n_obj, n_mesh, n_mat = len(O), len(bpy.data.meshes), len(bpy.data.materials)
    build_standard()
    assert (len(O), len(bpy.data.meshes), len(bpy.data.materials)) == (n_obj, n_mesh, n_mat)
    dup = [i.name for c in (O, bpy.data.meshes, bpy.data.materials, bpy.data.images) for i in c
           if ".00" in i.name]
    assert not dup, dup


harness.run(globals())

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
from common import tris  # noqa: E402
from lods_bake import TEX_DIR, bake_seat, lod_parts, make_seat_lods  # noqa: E402
from seat_recliner import build_recliner, hinges  # noqa: E402
from seat_standard import build_standard  # noqa: E402

build_standard()
build_recliner()
LODS = {k: make_seat_lods(k) for k in ("standard", "recliner")}
BAKES = {k: bake_seat(k, res=1024) for k in ("standard", "recliner")}
O = bpy.data.objects
FILES = {"standard": ["Standard_BaseColor", "Standard_Normal", "Standard_ORM", "Standard_BaseColor_Gold",
                      "Standard_Glow"],
         "recliner": ["Recliner_BaseColor", "Recliner_Normal", "Recliner_ORM", "Recliner_Glow"]}


def test_lod_budgets():
    for kind in ("standard", "recliner"):
        for lvl, cap in ((1, 500 if kind == "standard" else 520), (2, 150)):
            total = sum(tris(O[n]) for n in lod_parts(kind, lvl))
            assert 0 < total <= cap, (kind, lvl, total)


def test_lods_triangulated():
    # bake target and export mesh must share one triangulation (tangent-space normal maps)
    for kind in ("standard", "recliner"):
        for lvl in (1, 2):
            for n in lod_parts(kind, lvl):
                quads = [p.index for p in O[n].data.polygons if len(p.vertices) != 3]
                assert not quads, (n, len(quads))


def test_gold_shares_orm():
    from materials import SPECS
    assert SPECS["M_FabricGold"][2] == SPECS["M_FabricSilver"][2]


def test_hinges_kept():
    h = hinges()
    for lvl in (1, 2):
        for part, key in (("SM_Recliner_Back", "back"), ("SM_Recliner_Footrest", "footrest")):
            loc = O[f"{part}_LOD{lvl}"].matrix_world.translation
            assert all(abs(loc[i] - h[key][i]) < 1e-5 for i in range(3)), (part, lvl, tuple(loc))
    # the glow strip is merged into the back at every LOD (moves with it, one mesh fewer)
    assert "SM_Recliner_Glow_LOD1" not in O and "SM_Recliner_Glow_LOD2" not in O
    assert sorted(lod_parts("standard", 1)) == ["SM_SeatStd_ArmEnd_LOD1", "SM_SeatStd_Body_LOD1"]


def test_textures_written():
    for kind, names in FILES.items():
        for n in names:
            p = os.path.join(TEX_DIR, f"T_{n}.png")
            assert os.path.isfile(p), p
            img = bpy.data.images.load(p, check_existing=True)
            assert tuple(img.size) == (1024, 1024), (n, tuple(img.size))


def _images(mat):
    return {n.image.name: n.image for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image}


def test_colour_spaces():
    for kind in ("standard", "recliner"):
        mat = O[lod_parts(kind, 1)[0]].material_slots[0].material
        for name, img in _images(mat).items():
            want = "sRGB" if "BaseColor" in name else "Non-Color"
            assert img.colorspace_settings.name == want, (kind, name, img.colorspace_settings.name)


def test_lod1_material_uses_bake():
    for kind, stem in (("standard", "Standard"), ("recliner", "Recliner")):
        for lvl in (1, 2):
            for n in lod_parts(kind, lvl):
                mats = {s.material.name for s in O[n].material_slots}
                assert mats == {f"M_{stem}_Baked"}, (n, mats)
        names = set(_images(bpy.data.materials[f"M_{stem}_Baked"]))
        for suffix in ("BaseColor", "Normal", "ORM"):
            assert f"T_{stem}_{suffix}.png" in names or f"T_{stem}_{suffix}" in names, (stem, names)


harness.run(globals())

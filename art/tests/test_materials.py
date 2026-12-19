import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
from common import vendor  # noqa: E402
from materials import apply_materials  # noqa: E402
from seat_recliner import PARTS as REC_PARTS, build_recliner  # noqa: E402
from seat_standard import PARTS as STD_PARTS, build_standard  # noqa: E402

build_standard()
build_recliner()
apply_materials("hall")
NAMES = ["M_FabricSilver", "M_FabricGold", "M_Leather", "M_Walnut", "M_MetalDark", "M_ArmPad", "M_Glow",
         "M_AcousticFabric", "M_Carpet", "M_CoveLight", "M_ExitGreen"]


def _bsdf(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def test_all_materials_exist():
    missing = [n for n in NAMES if n not in bpy.data.materials]
    assert not missing, missing


def test_slots_assigned():
    for parts in (STD_PARTS, REC_PARTS):
        res = vendor("qa_check").run(objects=parts, profile="game")
        bad = [e for e in res["errors"] if "slot" in e or "material" in e.lower()]
        assert not bad, bad
        for n in parts:
            assert all(s.material for s in bpy.data.objects[n].material_slots), n


def test_glow_is_emissive_mask():
    b = _bsdf(bpy.data.materials["M_Glow"])
    col = b.inputs["Emission Color"]
    assert col.is_linked or tuple(col.default_value)[:3] == (1.0, 1.0, 1.0)
    assert b.inputs["Emission Strength"].default_value == 0.0


def test_variant_switch():
    apply_materials("standard", "gold")
    shell = bpy.data.objects["SM_SeatStd_Shell"]
    assert "M_FabricGold" in [s.material.name for s in shell.material_slots]
    assert "M_FabricSilver" not in [s.material.name for s in shell.material_slots]
    apply_materials("standard", "silver")
    assert "M_FabricSilver" in [s.material.name for s in shell.material_slots]


def test_no_wear_layer_on_hero():
    # wear moved to the baked LOD textures; the hero stays export-safe
    worn = {m.name for m in bpy.data.materials if any(n.name.startswith("TX_") for n in m.node_tree.nodes)}
    assert not worn, worn


def test_metals_binary():
    for m in bpy.data.materials:
        if m.name.startswith("M_"):
            v = _bsdf(m).inputs["Metallic"].default_value
            assert v in (0.0, 1.0), (m.name, v)


harness.run(globals())

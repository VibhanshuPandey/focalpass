import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
import harness  # noqa: E402
from detail_tiles import AO_FLOOR, RES, TILES, bake_hero_ao, bake_tiles, tile_path  # noqa: E402
from lods_bake import TARGETS  # noqa: E402
from seat_recliner import build_recliner  # noqa: E402
from seat_standard import build_standard  # noqa: E402

bake_tiles()
build_standard()
build_recliner()
AO = {k: bake_hero_ao(k, samples=16) for k in ("standard", "recliner")}


def _px(path):
    img = bpy.data.images.load(path, check_existing=False)
    a = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(a)
    w, h = img.size
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[..., :3], (w, h)


def test_tiles_exist_and_seamless():
    for key in TILES:
        a, size = _px(tile_path(key))
        assert size == (RES, RES), (key, size)
        wrap = np.abs(a[:, 0] - a[:, -1]).mean() + np.abs(a[0] - a[-1]).mean()
        inner = np.abs(a[:, 1] - a[:, 0]).mean() + np.abs(a[1] - a[0]).mean()
        assert wrap <= 2.5 * inner + 1e-3, (key, wrap, inner)   # the wrap seam is no worse than any pixel step
        assert a.std() > 0.002, (key, "flat tile")
        # no seam inside the tile either: no single row/column step stands out from the rest
        rows = np.abs(np.diff(a, axis=0)).mean((1, 2))
        cols = np.abs(np.diff(a, axis=1)).mean((0, 2))
        for steps in (rows, cols):
            assert steps.max() <= 4 * np.median(steps) + 1e-3, (key, float(steps.max()), float(np.median(steps)))


def test_hero_materials_export_safe():
    for ob in [bpy.data.objects[n] for k in TARGETS for n in TARGETS[k]]:
        for s in ob.material_slots:
            nt = s.material.node_tree
            assert not any(n.name.startswith("TX_") for n in nt.nodes), (s.material.name, "wear layer")
            b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            for k in ("Roughness", "Metallic"):
                assert not b.inputs[k].is_linked, (s.material.name, k)
            bc = b.inputs["Base Color"]
            assert not bc.is_linked or bc.links[0].from_node.type == "TEX_IMAGE", s.material.name
            nrm = b.inputs["Normal"]
            assert not nrm.is_linked or nrm.links[0].from_node.type == "NORMAL_MAP", s.material.name


def test_detail_tiles_wired():
    for name in ("M_FabricSilver", "M_Leather", "M_Walnut"):
        imgs = [n.image.name for n in bpy.data.materials[name].node_tree.nodes if n.type == "TEX_IMAGE"]
        assert any(i.startswith("T_Tile_") for i in imgs), (name, imgs)


def test_hero_vertex_ao():
    for kind in TARGETS:
        for n in TARGETS[kind]:
            attr = bpy.data.objects[n].data.color_attributes.get("AO")
            assert attr is not None, n
            c = np.empty(len(attr.data) * 4, np.float32)
            attr.data.foreach_get("color", c)
            c = c.reshape(-1, 4)[:, 0]
            assert c.min() >= AO_FLOOR - 0.01 and c.max() <= 1.0001, (n, c.min(), c.max())
    shell = bpy.data.objects["SM_Recliner_Base"].data.color_attributes["AO"]
    c = np.empty(len(shell.data) * 4, np.float32)
    shell.data.foreach_get("color", c)
    assert c.reshape(-1, 4)[:, 0].min() < 0.9, "no occlusion baked at all"


harness.run(globals())

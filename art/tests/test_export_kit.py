import json
import os
import struct
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402
from common import ART, tris  # noqa: E402
from detail_tiles import bake_hero_ao  # noqa: E402
from export_kit import export_kit  # noqa: E402
from materials import SPECS, _lin  # noqa: E402
from hall_modules import MODULES, build_hall  # noqa: E402
from lods_bake import TARGETS, bake_seat, lod_parts, make_seat_lods  # noqa: E402
from seat_recliner import build_recliner, eye_point, hinges  # noqa: E402
from seat_standard import build_standard  # noqa: E402

OUT = os.path.join(os.path.dirname(ART), "public", "models", "kit")
build_standard()
build_recliner()
for k in ("standard", "recliner"):
    make_seat_lods(k)
    bake_seat(k)
    bake_hero_ao(k, samples=16)
build_hall()
R = export_kit(OUT)
MAN = json.load(open(os.path.join(OUT, "manifest.json")))


def _gltf(name):
    with open(os.path.join(OUT, name), "rb") as f:
        data = f.read()
    n = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + n])


def _b2g(v):
    return [v[0], v[2], -v[1]]


def test_files_and_sizes():
    total = 0
    for f in ("seat_standard.glb", "seat_recliner.glb", "hall_kit.glb"):
        p = os.path.join(OUT, f)
        assert os.path.isfile(p), p
        kb = os.path.getsize(p) / 1024
        assert kb <= 300, (f, kb)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) / 1024
    assert total <= 2048, total


def test_glb_nodes():
    for f, kind in (("seat_standard.glb", "standard"), ("seat_recliner.glb", "recliner")):
        names = {n["name"] for n in _gltf(f)["nodes"]}
        want = set(TARGETS[kind]) | {p for lvl in (1, 2) for p in lod_parts(kind, lvl)}
        assert want <= names, (f, sorted(want - names))
    names = {n["name"] for n in _gltf("hall_kit.glb")["nodes"]}
    assert set(MODULES) <= names, sorted(set(MODULES) - names)


def _node_max_z(g, name):
    node = next(n for n in g["nodes"] if n["name"] == name)
    acc = g["accessors"][g["meshes"][node["mesh"]]["primitives"][0]["attributes"]["POSITION"]]
    hi = max(g["accessors"][g["meshes"][node["mesh"]]["primitives"][i]["attributes"]["POSITION"]]["max"][2]
             for i in range(len(g["meshes"][node["mesh"]]["primitives"])))
    return node.get("translation", [0, 0, 0])[2] + hi, acc


def test_faces_plus_z():
    g = _gltf("seat_recliner.glb")
    foot, _ = _node_max_z(g, "SM_Recliner_Footrest")
    base, _ = _node_max_z(g, "SM_Recliner_Base")
    assert foot > base, (foot, base)


def test_manifest_values():
    h = hinges()
    rec = MAN["recliner"]
    for k in ("back", "footrest"):
        assert all(abs(a - b) < 0.005 for a, b in zip(rec["hinges"][k], _b2g(h[k]))), (k, rec["hinges"][k])
    assert all(abs(a - b) < 0.005 for a, b in zip(rec["eye"]["upright"], _b2g(eye_point(0))))
    assert all(abs(a - b) < 0.005 for a, b in zip(rec["eye"]["reclined"], _b2g(eye_point(1))))
    O = bpy.data.objects
    for kind in ("standard", "recliner"):
        want = [sum(tris(O[n]) for n in TARGETS[kind])] + [sum(tris(O[n]) for n in lod_parts(kind, l)) for l in (1, 2)]
        assert MAN[kind]["tris"] == want, (kind, MAN[kind]["tris"], want)
    assert MAN["standard"]["eye"] == [0, 1.15, 0] and MAN["version"] == 1
    slide = rec["pose"]["footrestSlide"]
    assert slide[0] == 0 and slide[1] == 0 and slide[2] > 0, slide   # toward the screen (+Z)
    sr = MAN["hall"]["stairRail"]
    assert sr["module"] in MAN["hall"]["modules"] and abs(sr["rise"] - sr["run"] * sr["stepRise"] / sr["stepTread"]) < 1e-3
    for kind in ("standard", "recliner"):
        assert MAN[kind]["glowMaskColorSpace"] == "none" and "TEXCOORD_0" in MAN[kind]["glowMaskUse"]
        assert MAN[kind]["lodMeshes"]["1"] == lod_parts(kind, 1)
    assert set(MAN["hall"]["mounts"]) == set(MAN["hall"]["modules"])


def test_venue_triangle_budget():
    # worst viewer in the real 240-seat venue under the manifest's LOD policy, + a hall allowance
    import json as _json
    import math
    from vignette import LAYOUT, load_layout, seat_records
    seats = [s for s in seat_records(load_layout(LAYOUT)) if s["access"] != "wheelchair"]
    pol = MAN["standard"]["lodPolicy"]
    tri = {"standard": MAN["standard"]["tris"], "recliner": MAN["recliner"]["tris"]}
    hall_allowance = 25000
    worst = (0, None)
    for v in seats:
        ex, ey = v["loc"][0], v["loc"][1]
        d = sorted(((math.hypot(s["loc"][0] - ex, s["loc"][1] - ey), s) for s in seats), key=lambda e: e[0])
        t = hall_allowance
        for i, (dist, s) in enumerate(d):
            k = s["seat_type"]
            t += tri[k][0] if i < pol["heroInstances"] else tri[k][1] if dist < pol["lod1Within"] else tri[k][2]
        worst = max(worst, (t, v["row"] + str(v["n"])), key=lambda w: w[0])
    print(f"venue worst case: {worst[0]} tris at {worst[1]}")
    assert worst[0] <= pol["venueTriCap"], worst


def test_pose_signs_in_gltf():
    # rotate the recliner back's up-vector by backRotX[1] about +X in glTF space: it must lean away
    # from the screen (-Z) and stay above the hinge (+Y)
    import math
    from mathutils import Matrix, Vector
    from seat_recliner import _DIR
    up = Vector((_DIR.x, _DIR.z, -_DIR.y))
    r = Matrix.Rotation(math.radians(MAN["recliner"]["pose"]["backRotX"][1]), 3, "X") @ up
    assert r.z < up.z < 0 and r.y > 0, (tuple(up), tuple(r))
    for f in list(MAN["standard"]["variants"].values()) + [MAN["standard"]["glowMask"], MAN["recliner"]["glowMask"]]:
        assert os.path.isfile(os.path.join(OUT, f)), f


def test_exported_materials_match_spec():
    # glTF defaults are roughness 1 / metallic 1 / white: a dropped value turns fabric into white metal
    for f in ("seat_standard.glb", "seat_recliner.glb", "hall_kit.glb"):
        for m in _gltf(f)["materials"]:
            if m["name"] not in SPECS:
                continue
            _, col, rough, metal, _ = SPECS[m["name"]]
            p = m.get("pbrMetallicRoughness", {})
            assert abs(p.get("roughnessFactor", 1.0) - rough) < 0.02, (f, m["name"], p)
            assert abs(p.get("metallicFactor", 1.0) - metal) < 0.02, (f, m["name"], p)
            if "baseColorTexture" not in p:
                bc = p.get("baseColorFactor", [1, 1, 1, 1])
                assert all(abs(a - b) < 0.01 for a, b in zip(bc[:3], _lin(col))), (f, m["name"], bc)


def test_hero_detail_and_ao_exported():
    for f, kind in (("seat_standard.glb", "standard"), ("seat_recliner.glb", "recliner")):
        g = _gltf(f)
        assert "KHR_texture_transform" in g.get("extensionsUsed", []), f
        by_name = {n["name"]: n for n in g["nodes"]}
        for part in TARGETS[kind]:
            prims = g["meshes"][by_name[part]["mesh"]]["primitives"]
            assert all("COLOR_0" in p["attributes"] for p in prims), (f, part)
        for part in lod_parts(kind, 1) + lod_parts(kind, 2):
            prims = g["meshes"][by_name[part]["mesh"]]["primitives"]
            assert not any("COLOR_0" in p["attributes"] for p in prims), (f, part)


harness.run(globals())

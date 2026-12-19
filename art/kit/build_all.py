"""One command: empty scene -> the whole kit -> GLBs + manifest + review sheets + JSON summary.
Run: pnpm art:build  (headless Blender 5.3, see art/build.py)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

from common import ART, DIMS, tris, vendor  # noqa: E402
from detail_tiles import bake_hero_ao, bake_tiles  # noqa: E402
from export_kit import OUT_DEFAULT, export_kit  # noqa: E402
from hall_modules import MODULES, build_hall  # noqa: E402
from lods_bake import TARGETS, bake_seat, lod_parts, make_seat_lods  # noqa: E402
from seat_recliner import build_recliner, pose_recliner  # noqa: E402
from seat_standard import build_standard  # noqa: E402

REVIEW = os.path.join(ART, "review")


def _sheet(objs, name, res=768):
    O = bpy.data.objects
    for o in O:
        if o.type == "MESH":
            o.hide_render = True
    for n in objs:
        O[n].hide_set(False)
        O[n].hide_render = False
    out = os.path.join(REVIEW, f"{name}.png")
    vendor("review_shots").run(objects=objs, out=out, views=["front", "right", "back", "three_quarter"],
                               mode="material", res=res // 2)
    return out


def main(out_dir=OUT_DEFAULT, rebuild_tiles=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(REVIEW, exist_ok=True)
    if rebuild_tiles:
        bake_tiles()
    std, rec, hall = build_standard(), build_recliner(), build_hall()
    lods = {k: make_seat_lods(k) for k in TARGETS}
    for k in TARGETS:
        bake_seat(k)
        bake_hero_ao(k)
    files = export_kit(out_dir)

    qa = vendor("qa_check")
    qa_res = {"standard": qa.run(objects=list(TARGETS["standard"]), profile="game")}
    pose_recliner(0)
    qa_res["recliner"] = qa.run(objects=list(TARGETS["recliner"]), profile="game")
    for m in MODULES:
        qa_res[m] = qa.run(objects=[m], profile="game")

    sheets = [_sheet(list(TARGETS["standard"]), "seat_standard"),
              _sheet(list(TARGETS["recliner"]), "seat_recliner_upright")]
    pose_recliner(1)
    sheets.append(_sheet(list(TARGETS["recliner"]), "seat_recliner_reclined"))
    pose_recliner(0)
    sheets.append(_sheet(list(MODULES), "hall_kit"))

    O = bpy.data.objects
    b = DIMS["budget"]
    tri = {k: [sum(tris(O[n]) for n in TARGETS[k])] + [sum(tris(O[n]) for n in lod_parts(k, l)) for l in (1, 2)]
           for k in TARGETS}
    hall_tris = {m: tris(O[m]) for m in MODULES}
    budgets = {
        "standard": tri["standard"][0] <= b["standard_hero"] and tri["standard"][1] <= b["lod1"] and tri["standard"][2] <= b["lod2"],
        "recliner": tri["recliner"][0] <= b["recliner_hero"] and tri["recliner"][1] <= b["lod1"] and tri["recliner"][2] <= b["lod2"],
        "hall": all(t <= b["hall_module"] for t in hall_tris.values()),
        "files": all(kb <= b["glb_kb"] for f, kb in files["files"].items() if f.endswith(".glb")) and files["total_kb"] <= b["kit_kb"],
    }
    summary = {
        "qa_pass": all(r["pass"] for r in qa_res.values()),
        "qa_errors": {k: r["errors"] for k, r in qa_res.items() if r["errors"]},
        "budgets_met": all(budgets.values()), "budgets": budgets,
        "tris": {**tri, "hall": hall_tris}, "files_kb": files["files"], "total_kb": files["total_kb"],
        "review": [os.path.relpath(s, os.path.dirname(ART)).replace("\\", "/") for s in sheets],
    }
    print("@@SUMMARY " + json.dumps(summary))
    return summary


if __name__ == "__main__":
    s = main()
    sys.exit(0 if s["qa_pass"] and s["budgets_met"] else 1)

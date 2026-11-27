"""Export the kit for the web: three GLBs (meshopt geometry, WebP textures) + loose WebP variant/glow
textures + manifest.json (the engine contract, glTF space: Y up, +Z toward the screen).

Hero meshes carry export-safe materials (factors + seamless detail tiles) and AO in COLOR_0;
LOD1/LOD2 carry the baked atlas. Gold base colour and glow masks ship as separate WebP files the
engine swaps in / multiplies by seat status."""
import json
import os

import bpy

from common import ART, DIMS, tris, vendor
from hall_modules import MODULES
from lods_bake import STEM, TARGETS, TEX_DIR, lod_parts
from seat_recliner import D as RD, eye_point, hinges, pose_recliner

OUT_DEFAULT = os.path.join(os.path.dirname(ART), "public", "models", "kit")
WEBP_Q = 82
# LOD policy, sized against the spec's hard 150k-triangle venue cap (worst viewer, see test_export_kit):
# hero only for the selected seat + its 3 most visible neighbours, LOD1 nearer than 13 m, LOD2 beyond.
LOD_POLICY = {"heroInstances": 4, "heroFor": "selected seat + left, right and the seat in front",
              "lod1Within": 13.0, "units": "metres, eye to seat origin, horizontal", "venueTriCap": 150000}
GLOW_CONTRACT = ("multiply the per-seat status colour by this mask as emissive on the LOD meshes; it uses TEXCOORD_0 "
                 "of the LOD1/LOD2 meshes (the baked atlas, same UVs as baseColor). Hero meshes have their own "
                 "material M_Glow on the piping: drive its emissive per instance instead.")
MOUNTS = {   # glTF space of each module: Y up; 'front' = the side people see
    "SM_WallPanel": "wall: back face on the wall plane, origin bottom centre, front +Z",
    "SM_CoveStrip": "wall: back face on the wall plane at the trough base, front +Z, light washes up",
    "SM_StepLight": "riser: back face on the riser face, origin centre, front +Z (face it down the aisle)",
    "SM_MaskCurtain": "hangs from its track: origin top centre, extends down -Y, front +Z",
    "SM_Speaker": "wall: back face on the wall plane, origin centre, front +Z",
    "SM_ExitSign": "wall: back face on the wall plane, origin centre, front +Z",
    "SM_ExitDoor": "wall: back face on the wall plane, origin floor centre, front +Z",
    "SM_HandRail": "floor: origin at the base of its first post, level rail runs along -Z for 1.2 m",
    "SM_StairRail": "nosing: one tread, see stairRail",
    "SM_RailLevel": "nosing/landing: one tread, see stairRail",
    "SM_RailPost": "nosing/landing: origin at the post base",
    "SM_ProjectionPort": "back wall: back face on the wall plane, origin centre, front +Z (faces the screen)",
    "SM_StageSegment": "floor: origin at the stage front edge centre; platform runs back along -Z, fascia faces +Z (rotate 180 deg so the fascia faces the audience)",
    "SM_BaffleSegment": "screen surround: back face on the screen plane, origin centre, front +Z; rotate 90 deg about Z for side runs",
    "SM_MaskTrack": "ceiling/wall bracket: origin on the mount, track runs along X",
    "SM_CeilingCloud": "ceiling: origin at the ceiling mount (top centre), panel hangs 0.3 m below",
    "SM_AirGrille": "surface: back face on the mounting surface, origin centre, front +Z",
    "SM_RowMarker": "seat side or riser: back face on the mount, origin centre, front +Z (faces the aisle)",
}


def _g(v):
    """Blender (x, y, z) -> glTF (x, z, -y), rounded."""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def _webp(png, dst):
    img = bpy.data.images.load(png, check_existing=False)
    sc = bpy.context.scene
    st = sc.render.image_settings
    prev = (st.file_format, st.quality, st.color_mode)
    st.file_format, st.quality, st.color_mode = "WEBP", WEBP_Q, "RGB"
    try:
        img.save_render(dst, scene=sc)
    finally:
        st.file_format, st.quality, st.color_mode = prev
        bpy.data.images.remove(img)
    return os.path.basename(dst)


def _show(names):
    for n in names:
        ob = bpy.data.objects[n]
        ob.hide_set(False)
        ob.hide_viewport = False
        ob.hide_render = False


def _export(names, path, tangents, colors="NONE"):
    _show(names)
    kids = [c.name for n in names for c in bpy.data.objects[n].children_recursive]
    _show(kids)
    res = vendor("export_asset").run(
        preset="web", objects=list(dict.fromkeys(names + kids)), out=path, no_anim=True,
        set=[f"export_tangents={tangents}", f"export_vertex_color={colors}"])
    assert res["ok"], res
    return res["files"][0]


def export_kit(out_dir=OUT_DEFAULT):
    os.makedirs(out_dir, exist_ok=True)
    O = bpy.data.objects
    pose_recliner(0)
    files = {}
    for kind, fname in (("standard", "seat_standard.glb"), ("recliner", "seat_recliner.glb")):
        parts = list(TARGETS[kind]) + lod_parts(kind, 1) + lod_parts(kind, 2)
        roots = [n for n in parts if O[n].parent is None or O[n].parent.name not in parts]
        files[fname] = _export(roots, os.path.join(out_dir, fname), True, "ACTIVE")
    # hall modules at their own origins (the build lines them up for display)
    saved = {n: O[n].location.copy() for n in MODULES}
    try:
        for n in MODULES:
            O[n].location = (0, 0, 0)
        files["hall_kit.glb"] = _export(list(MODULES), os.path.join(out_dir, "hall_kit.glb"), False)
    finally:
        for n, loc in saved.items():
            O[n].location = loc
    loose = {}
    for stem, names in (("Standard", ("BaseColor", "BaseColor_Gold", "Glow")), ("Recliner", ("Glow",))):
        for s in names:
            loose[f"{stem}_{s}"] = _webp(os.path.join(TEX_DIR, f"T_{stem}_{s}.png"),
                                         os.path.join(out_dir, f"T_{stem}_{s}.webp"))

    def tri_lods(kind):
        return [sum(tris(O[n]) for n in TARGETS[kind])] + [sum(tris(O[n]) for n in lod_parts(kind, l)) for l in (1, 2)]

    h = hinges()
    manifest = {
        "version": 1,
        "space": "glTF: metres, Y up, +Z toward the screen; seat origin on the floor under the seat centre",
        "standard": {
            "file": "seat_standard.glb", "eye": [0, DIMS["standard"]["eye"], 0], "width": DIMS["standard"]["width"],
            "parts": list(TARGETS["standard"]), "rowEndOnly": ["SM_SeatStd_ArmEnd"],
            "lods": ["", "_LOD1", "_LOD2"], "lodMeshes": {"0": list(TARGETS["standard"]), "1": lod_parts("standard", 1),
                                                       "2": lod_parts("standard", 2)},
            "tris": tri_lods("standard"),
            "variants": {"silver": loose["Standard_BaseColor"], "gold": loose["Standard_BaseColor_Gold"]},
            "glowMask": loose["Standard_Glow"], "glowMaskColorSpace": "none", "glowMaskUse": GLOW_CONTRACT,
            "lodPolicy": LOD_POLICY,
            "heroMaterials": ("hero: glTF factors + seamless detail tiles placed by KHR_texture_transform + "
                              "ambient occlusion in COLOR_0 (enable vertexColors); LOD1/LOD2: baked atlas"),
        },
        "recliner": {
            "file": "seat_recliner.glb", "width": DIMS["recliner"]["width"], "parts": list(TARGETS["recliner"]),
            "hinges": {"back": _g(h["back"]), "footrest": _g(h["footrest"])},
            "backDeg": list(RD["back_deg"]), "footrestReach": RD["footrest_reach"],
            "pose": {"backRotX": [0, -(RD["back_deg"][1] - RD["back_deg"][0])], "footrestRotX": [0, -82],
                     "footrestSlide": [0, 0, round(__import__("seat_recliner")._SLIDE[0], 4)],
                     "note": ("t in [0, 1]: lerp each pair. Rotations are degrees about the node's own +X axis, "
                              "right-handed; the Blender->glTF basis change is itself a rotation about X, so "
                              "the signs are the same in glTF (negative tips the back toward +Y-up/-Z, i.e. "
                              "away from the screen). footrestSlide is a glTF-space translation at t = 1 "
                              "added to the footrest node; SM_Recliner_Linkage takes the same translation, "
                              "no rotation.")},
            "eye": {"upright": _g(eye_point(0)), "reclined": _g(eye_point(1))},
            "headPitchDeg": list(RD["head_pitch_deg"]),
            "lods": ["", "_LOD1", "_LOD2"], "lodMeshes": {"0": list(TARGETS["recliner"]), "1": lod_parts("recliner", 1),
                                                       "2": lod_parts("recliner", 2)},
            "tris": tri_lods("recliner"),
            "glowMask": loose["Recliner_Glow"], "glowMaskColorSpace": "none", "glowMaskUse": GLOW_CONTRACT,
            "lodPolicy": LOD_POLICY,
            "heroMaterials": ("hero: glTF factors + seamless detail tiles placed by KHR_texture_transform + "
                              "ambient occlusion in COLOR_0 (enable vertexColors); LOD1/LOD2: baked atlas"),
        },
        "hall": {"file": "hall_kit.glb", "modules": list(MODULES), "mounts": {m: MOUNTS[m] for m in MODULES},
                 "carpetMaterial": "M_Carpet",
                 "batching": "static modules sharing a material should be merged/instanced per material by the engine",
                 "stairRail": {"module": "SM_StairRail", "level": "SM_RailLevel", "post": "SM_RailPost",
                               "postEvery": DIMS["stair"]["post_every"], "run": DIMS["stair"]["rail_run"],
                               "rise": round(DIMS["stair"]["rail_run"] * DIMS["stair"]["rise"] / DIMS["stair"]["tread"], 4),
                               "railHeight": DIMS["stair"]["rail_height"],
                               "stepRise": DIMS["stair"]["rise"], "stepTread": DIMS["stair"]["tread"],
                               "note": ("one piece per tread, in module-local glTF space the flight climbs along -Z. Place pieces "
                                        "with the seats' yaw convention (local +Z faces the screen), so local -Z points away "
                                        "from the screen, i.e. up the rake (+z in venue space). SM_StairRail i at nosing i: "
                                        "origin + i*(0, rise, -run) in local space, scaled uniformly by venueRise/stepRise "
                                        "(keeps the pitch). Landings and the top extension: SM_RailLevel per tread at landing "
                                        "height. SM_RailPost at both ends of every run and every postEvery treads (scale its "
                                        "height only).")}},
    }
    pose_recliner(0)
    with open(os.path.join(out_dir, "manifest.json"), "w", newline="\n") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    sizes = {f: round(os.path.getsize(os.path.join(out_dir, f)) / 1024, 1) for f in sorted(os.listdir(out_dir))}
    return {"files": sizes, "total_kb": round(sum(sizes.values()), 1)}

"""Seat LODs and baked texture sets.

LOD1 (<= 700 tris per seat type) = each hero part decimated to its own target, unwrapped together
into one atlas; the hero is baked onto it (base colour, normal, AO, roughness, metallic -> ORM,
curvature, glow mask). LOD2 (<= 150) = LOD1 decimated again, so it shares the atlas. Recliner LODs
keep their hinge origins; the glow strip stays a child of the back at every LOD.
Wear: the baked curvature drives light edge wear and crease grime in the final texture (the
per-vertex guess on the hero smeared into blotches; see materials.py)."""
import os

import bmesh
import bpy
import numpy as np

from common import ART, join_into, vendor

TEX_DIR = os.path.join(ART, "out", "textures")
STEM = {"standard": "Standard", "recliner": "Recliner"}
# per-part triangle targets (LOD1, LOD2)
TARGETS = {
    # LOD1 sized so the worst viewer in a 240-seat venue stays under the spec's 150k venue cap
    # (4 hero seats + LOD1 within 13 m + LOD2 beyond); test_export_kit checks it on the real layout
    "standard": {"SM_SeatStd_Shell": (205, 48), "SM_SeatStd_Cushion": (95, 20), "SM_SeatStd_ArmL": (68, 24),
                 "SM_SeatStd_ArmEnd": (68, 24), "SM_SeatStd_Plate": (12, 12), "SM_SeatStd_Leg": (28, 12)},
    "recliner": {"SM_Recliner_Base": (250, 60), "SM_Recliner_Back": (180, 40), "SM_Recliner_Footrest": (34, 12),
                 "SM_Recliner_Glow": (12, 12), "SM_Recliner_Linkage": (24, 12)},
}
WEAR, GRIME = 0.15, 0.2   # plan values, now driven by the baked curvature
# Moving recliner parts are pulled apart (hero and bake target alike) while baking, so closed-pose
# contact shadows are not painted onto surfaces that open up when the seat reclines.
EXPLODE = {"recliner": {"SM_Recliner_Back": 2.0, "SM_Recliner_Footrest": 4.0, "SM_Recliner_Linkage": 4.0}}
EXTRUSION = 0.03          # ray reach covering LOD1's measured drift from the hero


# After baking, each seat's LOD parts are merged into as few meshes as possible (one material per
# seat type, so fewer meshes = fewer draw calls per instanced tier). Moving recliner parts stay apart.
LOD_GROUPS = {
    "standard": {"SM_SeatStd_Body": ["SM_SeatStd_Shell", "SM_SeatStd_Cushion", "SM_SeatStd_ArmL", "SM_SeatStd_Plate",
                                     "SM_SeatStd_Leg"],
                 "SM_SeatStd_ArmEnd": ["SM_SeatStd_ArmEnd"]},          # row ends only
    "recliner": {"SM_Recliner_Base": ["SM_Recliner_Base"],
                 "SM_Recliner_Back": ["SM_Recliner_Back", "SM_Recliner_Glow"],   # glow strip rides on the back
                 "SM_Recliner_Footrest": ["SM_Recliner_Footrest"],
                 "SM_Recliner_Linkage": ["SM_Recliner_Linkage"]},
}


def _part_lods(kind, level):
    return [f"{n}_LOD{level}" for n in TARGETS[kind]]


def lod_parts(kind, level):
    """Final LOD meshes (after merge_lods)."""
    return [f"{g}_LOD{level}" for g in LOD_GROUPS[kind]]


def merge_lods(kind):
    O = bpy.data.objects
    for lvl in (1, 2):
        for group, members in LOD_GROUPS[kind].items():
            names = [f"{m}_LOD{lvl}" for m in members]
            target_name = f"{group}_LOD{lvl}"
            head = O[names[0]]
            rest = [O[n] for n in names[1:]]
            for r in rest:
                r.parent = None if r.parent and r.parent.name in names else r.parent
            if rest:
                join_into(head, rest)
            if head.name != target_name:
                head.name = target_name
                head.data.name = target_name
            assert head.name == target_name, head.name


def _tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def _decimated(src, name, target):
    """Copy src (same transform/parent/collections) with its mesh collapsed to about target tris."""
    old = bpy.data.objects.get(name)
    if old:
        me_old = old.data
        bpy.data.objects.remove(old, do_unlink=True)
        if me_old.users == 0:
            bpy.data.meshes.remove(me_old)
    ob = src.copy()
    ob.data = src.data.copy()
    ob.name = ob.data.name = name
    for c in src.users_collection:
        c.objects.link(ob)
    for a in list(ob.data.color_attributes):   # LODs carry AO in the baked ORM, not vertex colours
        ob.data.color_attributes.remove(a)
    n = _tri_count(ob.data)
    if target < n:
        d = ob.modifiers.new("Decimate", "DECIMATE")
        d.decimate_type, d.ratio, d.use_collapse_triangulate = "COLLAPSE", max(target / n, 0.005), True
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob],
                                       selected_editable_objects=[ob]):
            assert bpy.ops.object.modifier_apply(modifier=d.name) == {"FINISHED"}
    bm = bmesh.new()  # parts already under target skip decimation: triangulate them too, so the
    bm.from_mesh(ob.data)  # bake target and the exported mesh share one triangulation
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def _unwrap_together(obs):
    """One atlas for all parts: multi-object Smart UV Project, consistent texel density."""
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    for o in obs:
        o.hide_set(False)
        o.select_set(True)
    vl.objects.active = obs[0]
    with bpy.context.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs,
                                   selected_editable_objects=obs):
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.012, scale_to_bounds=False)
        bpy.ops.uv.pack_islands(margin=0.012, rotate=True)
        bpy.ops.object.mode_set(mode="OBJECT")


def make_seat_lods(kind):
    O = bpy.data.objects
    for lvl in (1, 2):
        for n, (t1, t2) in TARGETS[kind].items():
            src = O[n] if lvl == 1 else O[f"{n}_LOD1"]
            _decimated(src, f"{n}_LOD{lvl}", t1 if lvl == 1 else t2)
        if lvl == 1:
            _unwrap_together([O[n] for n in _part_lods(kind, 1)])
    for lvl in (1, 2):
        if kind == "recliner":
            g, b = O[f"SM_Recliner_Glow_LOD{lvl}"], O[f"SM_Recliner_Back_LOD{lvl}"]
            g.parent, g.matrix_parent_inverse = b, O["SM_Recliner_Glow"].matrix_parent_inverse.copy()
        for n in _part_lods(kind, lvl):
            O[n].hide_set(True)
            O[n].hide_render = True
    bpy.context.view_layer.update()
    return {lvl: {n: _tri_count(O[n].data) for n in _part_lods(kind, lvl)} for lvl in (1, 2)}


def _bake_low(kind):
    """Temporary joined copy of the LOD1 parts (one material) as the bake target."""
    O = bpy.data.objects
    name = f"SM_tmp_bake_{kind}"
    old = O.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    mat = bpy.data.materials.get("M_tmp_bake") or bpy.data.materials.new("M_tmp_bake")
    copies = []
    coll = O[_part_lods(kind, 1)[0]].users_collection[0]
    for n in _part_lods(kind, 1):
        c = O[n].copy()
        c.data = O[n].data.copy()
        c.parent = None
        c.matrix_world = O[n].matrix_world.copy()
        dx = _explode_dx(kind, n.removesuffix("_LOD1"))
        c.matrix_world.translation.x += dx
        c.data.materials.clear()
        c.data.materials.append(mat)
        for p in c.data.polygons:
            p.material_index = 0
        coll.objects.link(c)
        c.hide_set(False)
        c.hide_render = False
        copies.append(c)
    low = copies[0]
    low.name = name
    bpy.context.view_layer.update()
    join_into(low, copies[1:])
    return low


def _explode_dx(kind, hero_name):
    ex = EXPLODE.get(kind, {})
    if hero_name == "SM_Recliner_Glow":
        hero_name = "SM_Recliner_Back"      # the glow strip rides on the back
    return ex.get(hero_name, 0.0)


def _explode_hero(kind, sign):
    for n, dx in EXPLODE.get(kind, {}).items():
        bpy.data.objects[n].location.x += sign * dx   # children (glow) follow their parent
    bpy.context.view_layer.update()


def _drop_images(prefix):
    for img in list(bpy.data.images):
        if img.name.startswith(prefix):
            bpy.data.images.remove(img)


def _px(path):
    img = bpy.data.images.load(path, check_existing=False)
    a = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(a)
    return img, a.reshape(-1, 4)


def _save(img, a, path):
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    bpy.data.images.remove(img)


def _apply_wear(stem, bc_name):
    """Edge wear (convex -> lighter, smoother) and crease grime from the baked curvature.
    Metal pixels (the brass piping) are left alone."""
    p = lambda s: os.path.join(TEX_DIR, f"T_{s}.png")  # noqa: E731
    _, curv = _px(p(f"{stem}_CURV"))
    _, metal = _px(p(f"{stem}_M"))
    c, dielectric = curv[:, 0], metal[:, 0] < 0.5
    edge = np.clip((c - 0.56) / 0.14, 0, 1) * WEAR * dielectric
    crease = np.clip((0.44 - c) / 0.14, 0, 1) * GRIME * dielectric
    img, bc = _px(p(bc_name))
    rgb = bc[:, :3]
    rgb = rgb * (1 - 0.5 * crease[:, None])
    rgb = rgb + (np.minimum(rgb * 1.45 + 0.03, 1) - rgb) * edge[:, None] * 4
    bc[:, :3] = np.clip(rgb, 0, 1)
    _save(img, bc, p(bc_name))
    return edge


def _finalise(stem, edge):
    p = lambda s: os.path.join(TEX_DIR, f"T_{s}.png")  # noqa: E731
    img, orm = _px(p(f"{stem}_ORM"))
    orm[:, 1] = np.clip(orm[:, 1] - edge * 0.8, 0.05, 1)   # rubbed edges are smoother
    _save(img, orm, p(f"{stem}_ORM"))
    for src, dst in (("BC", "BaseColor"), ("N", "Normal"), ("E", "Glow")):
        if os.path.exists(p(f"{stem}_{src}")):
            os.replace(p(f"{stem}_{src}"), p(f"{stem}_{dst}"))


def _baked_material(stem):
    name = f"M_{stem}_Baked"
    files = [os.path.join(TEX_DIR, f"T_{stem}_{s}.png") for s in ("BaseColor", "Normal", "ORM")]
    for f in files:
        img = bpy.data.images.get(os.path.basename(f))
        if img:
            bpy.data.images.remove(img)
    vendor("build_pbr_material").run(name=name, textures=files)
    return bpy.data.materials[name]


def bake_seat(kind, res=1024, samples=96):
    from materials import apply_materials
    os.makedirs(TEX_DIR, exist_ok=True)
    stem = STEM[kind]
    O = bpy.data.objects
    hero = list(TARGETS[kind])
    low = _bake_low(kind)
    _explode_hero(kind, +1)
    try:
        res_main = _bake_all(kind, stem, low, hero, res, samples)
    finally:
        _explode_hero(kind, -1)
    return _post(kind, stem, low, res_main)


def _bake_all(kind, stem, low, hero, res, samples):
    from materials import apply_materials
    glow = bpy.data.materials["M_Glow"]
    gb = next(n for n in glow.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bm = vendor("bake_maps")
    _drop_images(f"T_{stem}_")
    res_main = bm.run(low=low.name, high=hero, maps=["normal", "ao", "roughness", "metallic", "basecolor", "curvature"],
                      res=res, samples=samples, out=TEX_DIR, name=stem, pack_orm=True, device="GPU",
                      extrusion=EXTRUSION)
    gb.inputs["Emission Strength"].default_value = 1.0          # glow mask: only the piping emits
    try:
        bm.run(low=low.name, high=hero, maps=["emit"], res=res, samples=4, out=TEX_DIR, name=stem, device="GPU",
               extrusion=EXTRUSION)
    finally:
        gb.inputs["Emission Strength"].default_value = 0.0
    if kind == "standard":
        apply_materials("standard", "gold")
        try:
            bm.run(low=low.name, high=hero, maps=["basecolor"], res=res, samples=samples, out=TEX_DIR,
                   name=f"{stem}_Gold", device="GPU", extrusion=EXTRUSION)
        finally:
            apply_materials("standard", "silver")
    return res_main


def _post(kind, stem, low, res_main):
    O = bpy.data.objects
    edge = _apply_wear(stem, f"{stem}_BC")
    if kind == "standard":
        _apply_wear(stem, f"{stem}_Gold_BC")
        os.replace(os.path.join(TEX_DIR, f"T_{stem}_Gold_BC.png"), os.path.join(TEX_DIR, f"T_{stem}_BaseColor_Gold.png"))
    _finalise(stem, edge)
    _drop_images(f"T_{stem}_")
    me = low.data
    bpy.data.objects.remove(low, do_unlink=True)
    bpy.data.meshes.remove(me)
    mat = _baked_material(stem)
    for lvl in (1, 2):
        for n in _part_lods(kind, lvl):
            O[n].data.materials.clear()
            O[n].data.materials.append(mat)
            for p in O[n].data.polygons:
                p.material_index = 0
    merge_lods(kind)
    return {"device": res_main["device"], "textures": sorted(f for f in os.listdir(TEX_DIR) if f.startswith(f"T_{stem}_"))}

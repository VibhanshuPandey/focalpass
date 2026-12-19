"""Shared numbers and helpers for the FocalPass seat and hall kit (Blender 5.3)."""
import importlib
import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
VENDOR = os.path.join(ART, "vendor", "blender-skills")
for _p in (VENDOR, HERE):
    if _p not in sys.path:
        sys.path.insert(0, _p)

# One source for every spec number (metres, degrees). Blender Z up, seat front faces -Y.
DIMS = {
    "standard": {
        "eye": 1.15,
        "width": 0.55,          # row spacing incl. one shared armrest
        "seat_height": 0.45,
        "back_top": 1.05,
        "back_tilt_deg": 10,
        "seat_depth": 0.55,
        "cushion_width": 0.48,
    },
    "recliner": {
        "width": 0.80,
        "seat_height": 0.48,
        "back_top": 1.10,
        "eye_upright": 1.12,
        "eye_reclined": 0.95,
        "eye_back_shift": 0.30,
        "head_pitch_deg": (0, 17),
        "back_deg": (100, 150),
        "footrest_reach": 0.5,
    },
    "stair": {
        "rise": 0.17,           # per step
        "tread": 0.30,
        "rail_height": 0.9,     # rail top above the nosing line
        "rail_run": 0.30,       # one rail piece per tread (SM_StairRail sloped, SM_RailLevel level)
        "post_every": 4,        # SM_RailPost every n treads and at each end
    },
    "budget": {
        "standard_hero": 2500,
        "recliner_hero": 4000,
        "lod1": 700,
        "lod2": 150,
        "hall_module": 1000,
        "texture": 1024,
        "glb_kb": 300,
        "kit_kb": 2048,
    },
}


def _purge_orphans(prefixes=("SM_", "M_", "T_")):
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.images):
        for idb in list(coll):
            if idb.users == 0 and idb.name.startswith(prefixes):
                coll.remove(idb)


def reset_collection(name):
    """Empty collection `name` (objects + orphaned SM_/M_/T_ data it made) and return it linked to the scene."""
    coll = bpy.data.collections.get(name)
    if coll is None:
        coll = bpy.data.collections.new(name)
    for ob in list(coll.all_objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for child in list(coll.children):
        coll.children.unlink(child)
    _purge_orphans()
    scene_coll = bpy.context.scene.collection
    if coll.name not in scene_coll.children:
        scene_coll.children.link(coll)
    return coll


def new_object(name, mesh, coll):
    """Link a mesh as object `name`; mesh is renamed to match. Fails loudly on name clashes."""
    mesh.name = name
    ob = bpy.data.objects.new(name, mesh)
    coll.objects.link(ob)
    assert ob.name == name, f"name clash: wanted {name}, got {ob.name}"
    return ob


def box(name, size, loc, coll):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    bm.to_mesh(me)
    bm.free()
    ob = new_object(name, me, coll)
    ob.location = loc
    return ob


def tris(obj):
    """Triangle count of the evaluated object (modifiers included)."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = ev.to_mesh()
    try:
        me.calc_loop_triangles()
        return len(me.loop_triangles)
    finally:
        ev.to_mesh_clear()


def box_uv(ob, scale=1.0):
    """Box-project UVs by each face's dominant normal axis (metres * scale). Good for tiling materials."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in f.loops:
            co = lp.vert.co
            lp[uv].uv = (co[a] * scale, co[b] * scale)
    bm.to_mesh(me)
    bm.free()


def material(name, color=(0.5, 0.5, 0.5, 1.0)):
    """Get or create a placeholder material (Task 4 replaces the look)."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = color
        mat.diffuse_color = color
    return mat


def apply_modifiers(ob):
    """Apply every modifier on ob, in order (needs an operator; context overridden)."""
    for name in [m.name for m in ob.modifiers]:
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob],
                                       selected_editable_objects=[ob]):
            res = bpy.ops.object.modifier_apply(modifier=name)
        assert res == {"FINISHED"}, (ob.name, name, res)


def world_bbox(obs):
    import mathutils
    pts = [ob.matrix_world @ mathutils.Vector(c) for ob in obs for c in ob.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    return lo, hi


def loft(name, sections, coll, caps=True):
    """Mesh from a list of closed rings (each a list of 3D points, same count): quads between
    consecutive rings, n-gon caps on the first and last ring. Normals recalculated outward."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in ring] for ring in sections]
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps:
        bm.faces.new(rings[0])
        bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return new_object(name, me, coll)


def join_into(target, others):
    """Merge `others` (objects, world transforms honoured) into target's mesh, then delete them.
    Material slots must already match by index across all parts."""
    bm = bmesh.new()
    bm.from_mesh(target.data)
    inv = target.matrix_world.inverted()
    for ob in others:
        tmp = ob.data.copy()
        tmp.transform(inv @ ob.matrix_world)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bm.to_mesh(target.data)
    bm.free()
    for ob in others:
        me = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if me.users == 0:
            bpy.data.meshes.remove(me)


def set_mats(ob, mats, index=0):
    ob.data.materials.clear()
    for m in mats:
        ob.data.materials.append(m)
    for p in ob.data.polygons:
        p.material_index = index


def vendor(module):
    """Import a vendored blender-skills script by name (e.g. vendor("qa_check"))."""
    return importlib.import_module(module)

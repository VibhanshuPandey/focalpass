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


def vendor(module):
    """Import a vendored blender-skills script by name (e.g. vendor("qa_check"))."""
    return importlib.import_module(module)

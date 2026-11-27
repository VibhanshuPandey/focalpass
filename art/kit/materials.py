"""Premium kit materials (Blender 5.3 Principled, metal/rough). Procedural detail (weave, grain,
walnut figure, roughness breakup) is baked to texture sets in Task 6; the web never sees nodes.

apply_materials(kind, variant) builds the materials kind needs (idempotent: each material's nodes
are rebuilt from scratch) and puts them on that kind's objects. Light wear goes on fabric and
leather only, via the vendored smart_material layer group."""
import bpy

from common import vendor

# name: (preset, sRGB colour, roughness, metallic, extras)
SPECS = {
    "M_FabricSilver": ("fabric", (0.10, 0.12, 0.15), 0.84, 0, {"Sheen Weight": 0.25, "Sheen Roughness": 0.5}),
    "M_FabricGold": ("fabric", (0.18, 0.07, 0.12), 0.84, 0, {"Sheen Weight": 0.35, "Sheen Roughness": 0.45}),
    "M_Leather": ("plastic", (0.21, 0.035, 0.04), 0.48, 0, {}),
    "M_Walnut": ("wood", (0.24, 0.12, 0.065), 0.42, 0, {"Coat Weight": 0.4, "Coat Roughness": 0.1}),
    # dark bronze is a powder coat (dielectric): a metallic base colour must be bright (F0), never dark
    "M_MetalDark": ("plastic", (0.12, 0.10, 0.085), 0.45, 0, {"Coat Weight": 0.3, "Coat Roughness": 0.25}),
    "M_ArmPad": ("rubber", (0.06, 0.06, 0.065), 0.70, 0, {}),
    "M_Glow": ("brass", (0.78, 0.58, 0.38), 0.32, 1, {}),
    "M_AcousticFabric": ("fabric", (0.09, 0.09, 0.10), 0.95, 0, {"Sheen Weight": 0.3}),
    "M_Carpet": ("fabric", (0.07, 0.06, 0.11), 0.97, 0, {}),
    "M_CoveLight": ("plastic", (0.90, 0.88, 0.84), 0.30, 0, {}),
    "M_ExitGreen": ("plastic", (0.05, 0.60, 0.25), 0.30, 0, {}),
}
# emissive defaults: Glow is a mask the engine drives (0 here); hall lights have a working default
EMISSION = {"M_Glow": ((1, 1, 1), 0.0), "M_CoveLight": ((1.0, 0.82, 0.62), 4.0),
            "M_ExitGreen": ((0.1, 1.0, 0.35), 8.0)}
# Light wear: rubbed edges go a touch lighter and shinier. Until Task 6 bakes a curvature map, the
# layer only has a per-vertex curvature guess from these mid-poly meshes, which smears into blotches
# on flat faces; so it is installed now at (near) zero and turned up with the baked map in Task 6.
WEAR = {
    "M_FabricSilver": dict(under_color=(0.20, 0.22, 0.27), under_roughness=0.7, wear=0.04),
    "M_FabricGold": dict(under_color=(0.36, 0.14, 0.25), under_roughness=0.55, wear=0.04),
    "M_Leather": dict(under_color=(0.28, 0.07, 0.06), under_roughness=0.32, wear=0.0),
}
KIND_FABRIC = {"silver": "M_FabricSilver", "gold": "M_FabricGold"}  # same roughness: Gold reuses the baked ORM
OBJECTS = {
    "standard": ["SM_SeatStd_Shell", "SM_SeatStd_Cushion", "SM_SeatStd_ArmL", "SM_SeatStd_ArmEnd",
                 "SM_SeatStd_Plate", "SM_SeatStd_Leg"],
    "recliner": ["SM_Recliner_Base", "SM_Recliner_Back", "SM_Recliner_Footrest", "SM_Recliner_Glow",
                 "SM_Recliner_Linkage"],
    "hall": [],
}
NEEDS = {
    "standard": ["M_FabricSilver", "M_FabricGold", "M_ArmPad", "M_MetalDark", "M_Glow"],
    "recliner": ["M_Leather", "M_Walnut", "M_MetalDark", "M_Glow"],
    "hall": ["M_AcousticFabric", "M_Carpet", "M_CoveLight", "M_ExitGreen", "M_MetalDark", "M_ArmPad"],
}


def _bsdf(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def _lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def _bump(nt, bsdf, tex, strength, distance):
    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (bsdf.location.x - 220, bsdf.location.y - 520)
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    nt.links.new(tex, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def _coords(nt):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-1300, 0)
    return tc.outputs["Object"]


def _rough_breakup(nt, bsdf, co, base, amount, scale=18.0):
    """Roughness varies +-amount across the surface (constant roughness reads as CG)."""
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-900, -200)
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(co, noise.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.location = (-650, -200)
    mr.inputs["To Min"].default_value = base - amount
    mr.inputs["To Max"].default_value = base + amount
    nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])


def _detail(name, mat):
    nt = mat.node_tree
    b = _bsdf(mat)
    co = _coords(nt)
    preset, col, rough = SPECS[name][0], SPECS[name][1], SPECS[name][2]
    if name.startswith("M_Fabric") or name in ("M_AcousticFabric", "M_Carpet"):
        weave = nt.nodes.new("ShaderNodeTexWave")  # fine woven rib
        weave.location = (-900, -520)
        weave.inputs["Scale"].default_value = 260.0 if name != "M_Carpet" else 120.0
        weave.inputs["Distortion"].default_value = 2.0
        nt.links.new(co, weave.inputs["Vector"])
        _bump(nt, b, weave.outputs["Fac"], 0.12, 0.0006)
        _rough_breakup(nt, b, co, rough, 0.06)
    elif name == "M_Leather":
        grain = nt.nodes.new("ShaderNodeTexVoronoi")  # pebbled hide
        grain.location = (-900, -520)
        grain.inputs["Scale"].default_value = 420.0
        nt.links.new(co, grain.inputs["Vector"])
        _bump(nt, b, grain.outputs["Distance"], 0.25, 0.0005)
        _rough_breakup(nt, b, co, rough, 0.07)
    elif name == "M_Walnut":
        figure = nt.nodes.new("ShaderNodeTexWave")  # long walnut figure along the arm
        figure.location = (-900, 200)
        figure.bands_direction = "X"  # stripes run along the arm (Y)
        figure.inputs["Scale"].default_value = 3.0
        figure.inputs["Distortion"].default_value = 6.0
        figure.inputs["Detail"].default_value = 4.0
        nt.links.new(co, figure.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (-650, 200)
        ramp.color_ramp.elements[0].color = (*_lin((0.13, 0.06, 0.03)), 1)
        ramp.color_ramp.elements[1].color = (*_lin(col), 1)
        nt.links.new(figure.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        _rough_breakup(nt, b, co, rough, 0.08, scale=40.0)
    elif name in ("M_MetalDark", "M_ArmPad", "M_Glow"):
        _rough_breakup(nt, b, co, rough, 0.08, scale=30.0)


def build(name):
    preset, col, rough, metal, extras = SPECS[name]
    vendor("build_pbr_material").run(name=name, preset=preset, color=col)
    mat = bpy.data.materials[name]
    b = _bsdf(mat)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = float(metal)
    for k, v in extras.items():
        b.inputs[k].default_value = v
    if name in EMISSION:
        c, s = EMISSION[name]
        b.inputs["Emission Color"].default_value = (*c, 1)
        b.inputs["Emission Strength"].default_value = s
    _detail(name, mat)
    mat.diffuse_color = (*_lin(col), 1)
    mat.use_fake_user = name in KIND_FABRIC.values() or name == "M_Carpet"  # unused variant / material-only
    return mat


def _wear(objs, mats):
    sm = vendor("smart_material")
    for ob in objs:
        sm.curvature_attribute(ob, 0.02, 1.0)
    ng = sm.build_group()
    for m in mats:
        w = WEAR[m.name]
        # plan said wear 0.15 / grime 0.2 / breakup 0.3: see the WEAR note above
        vals = {"Wear": w["wear"], "Grime": 0.0, "Dust": 0.0, "Rust": 0.0, "Breakup": 0.15, "Scale": 0.1,
                "Under Color": sm._lin(w["under_color"]), "Under Metallic": 0.0,
                "Under Roughness": w["under_roughness"], "Grime Color": sm._lin((0.10, 0.08, 0.07)),
                "Dust Color": sm._lin((0.71, 0.67, 0.6))}
        sm._apply_mat(m, ng, vals, None, None, None)


def apply_materials(kind, variant="silver"):
    built = {n: build(n) for n in NEEDS[kind]}
    objs = [bpy.data.objects[n] for n in OBJECTS[kind] if n in bpy.data.objects]
    fabric_names = set(KIND_FABRIC.values()) | {"M_FabricSeat"}
    for ob in objs:
        for slot in ob.material_slots:
            cur = slot.material.name if slot.material else None
            if kind == "standard" and cur in fabric_names:
                slot.material = built[KIND_FABRIC[variant]]
            elif cur in built:
                slot.material = built[cur]
    worn = [m for n, m in built.items() if n in WEAR and any(
        s.material == m for o in objs for s in o.material_slots)]
    if worn:
        _wear([o for o in objs if any(s.material in worn for s in o.material_slots)], worn)
    for n in ("M_FabricSeat",):  # retired placeholder
        m = bpy.data.materials.get(n)
        if m and m.users == 0:
            bpy.data.materials.remove(m)
    return sorted(built)

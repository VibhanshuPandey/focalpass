"""Premium kit materials (Blender 5.3 Principled, metal/rough), export-safe.

Every production material uses only what glTF carries: base colour / roughness / metallic as plain
values or image textures, normal from an image through a Normal Map node, sheen / clearcoat /
emission factors. Fine detail (fabric weave, leather grain, walnut figure) comes from small
seamless tiles (detail_tiles.py) placed with a Mapping node -> KHR_texture_transform.
The procedural versions (procedural=True) exist only as the source the tiles are baked from.
Wear lives in the baked LOD textures (lods_bake.py) and hero AO in vertex colours, not here."""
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
    "M_PortGlass": ("plastic", (0.02, 0.022, 0.026), 0.05, 0, {}),      # booth port: dark, glossy, opaque (no booth interior)
    "M_RowSign": ("plastic", (0.85, 0.80, 0.72), 0.4, 0, {}),           # row plaque face, soft glow
    "M_CloudLight": ("plastic", (0.90, 0.88, 0.84), 0.30, 0, {}),       # ceiling-cloud LED edge (dims with the house)
}
# emissive defaults: Glow is a mask the engine drives (0 here); hall lights have a working default
EMISSION = {"M_Glow": ((1, 1, 1), 0.0), "M_CoveLight": ((1.0, 0.82, 0.62), 4.0),
            "M_ExitGreen": ((0.1, 1.0, 0.35), 8.0), "M_RowSign": ((1.0, 0.86, 0.68), 1.5), "M_CloudLight": ((1.0, 0.82, 0.62), 2.0),
            "M_PortGlass": ((0.7, 0.8, 1.0), 0.0)}
# detail tile per material: (tile key, map, tile size in metres, normal strength)
DETAIL = {
    "M_FabricSilver": ("Fabric", "normal", 0.10, 0.6), "M_FabricGold": ("Fabric", "normal", 0.10, 0.6),
    "M_AcousticFabric": ("Fabric", "normal", 0.10, 0.4), "M_Carpet": ("Carpet", "normal", 0.25, 0.7),
    "M_Leather": ("Leather", "normal", 0.12, 0.7), "M_Walnut": ("Walnut", "basecolor", 0.40, 0.0),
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
    "hall": ["M_AcousticFabric", "M_Carpet", "M_CoveLight", "M_ExitGreen", "M_MetalDark", "M_ArmPad",
             "M_PortGlass", "M_RowSign", "M_CloudLight"],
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


def _procedural_detail(name, mat):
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


def _tile_detail(name, mat):
    if name not in DETAIL:
        return
    from detail_tiles import tile_path
    key, kind, size, strength = DETAIL[name]
    nt = mat.node_tree
    b = _bsdf(mat)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-1100, -300)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.location = (-900, -300)
    mp.vector_type = "POINT"
    mp.inputs["Scale"].default_value = (1 / size, 1 / size, 1)   # hero UVs are box-projected in metres
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-650, -300)
    tex.image = bpy.data.images.load(tile_path(key, kind), check_existing=True)
    tex.image.colorspace_settings.name = "sRGB" if kind == "basecolor" else "Non-Color"
    nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    if kind == "basecolor":
        nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    else:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.location = (-350, -300)
        nm.inputs["Strength"].default_value = strength
        nt.links.new(tex.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])


def build(name, procedural=False, as_name=None):
    """Build material `name` from SPECS (idempotent). procedural=True: the node-based source used
    only to bake detail tiles (saved as `as_name`)."""
    preset, col, rough, metal, extras = SPECS[name]
    target = as_name or name
    vendor("build_pbr_material").run(name=target, preset=preset, color=col)
    mat = bpy.data.materials[target]
    b = _bsdf(mat)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = float(metal)
    for k, v in extras.items():
        b.inputs[k].default_value = v
    if name in EMISSION:
        c, s = EMISSION[name]
        b.inputs["Emission Color"].default_value = (*c, 1)
        b.inputs["Emission Strength"].default_value = s
    if procedural:
        _procedural_detail(name, mat)
    else:
        _tile_detail(name, mat)
    mat.diffuse_color = (*_lin(col), 1)
    mat.use_fake_user = target in KIND_FABRIC.values() or target == "M_Carpet"  # unused variant / material-only
    return mat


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
    for n in ("M_FabricSeat",):  # retired placeholder
        m = bpy.data.materials.get(n)
        if m and m.users == 0:
            bpy.data.materials.remove(m)
    return sorted(built)

"""Builds the scout ship and bakes its PBR textures.

Usage (any Python with the `bpy` module, or Blender itself):
    python tools/blender/build-ship.py <output-dir> [texture-size]

Writes ship-raw.glb and preview PNGs. Nose points to +Y in Blender (-Z in glTF).
"""
import math
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector

OUT = Path(sys.argv[1]).resolve()
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
OUT.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for backend in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = backend
        prefs.get_devices()
        if any(d.type == backend for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == backend
            scene.cycles.device = "GPU"
            break
    except TypeError:
        continue
print("cycles device:", scene.cycles.device)

# ── Materials ────────────────────────────────────────────────────────────────
# Every material exposes colour / rough / metal / emit sockets so each channel
# can be baked through an emission shader.
channels = {}


def srgb(hex_value):
    v = [int(hex_value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v) + (1,)


def make_material(name, base, rough, metal, *, panels=0.0, wear=0.0, livery=False, emit=None, cells=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    n, link = nt.nodes, nt.links.new
    n.clear()

    def node(kind, **props):
        item = n.new(kind)
        for key, value in props.items():
            setattr(item, key, value)
        return item

    def math_node(op, a, b=0.0, c=0.0):
        m = node("ShaderNodeMath", operation=op)
        for i, v in enumerate((a, b, c)):
            if hasattr(v, "is_output"):
                link(v, m.inputs[i])
            else:
                m.inputs[i].default_value = v
        return m.outputs[0]

    def mix(fac, a, b, blend="MIX"):
        m = node("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if hasattr(v, "is_output"):
                link(v, sock)
            else:
                sock.default_value = v
        return m.outputs[2]

    geo = node("ShaderNodeNewGeometry")
    pos = node("ShaderNodeSeparateXYZ")
    link(geo.outputs["Position"], pos.inputs[0])
    nrm = node("ShaderNodeSeparateXYZ")
    link(geo.outputs["True Normal"], nrm.inputs[0])
    px, py, pz = pos.outputs
    upness = math_node("GREATER_THAN", math_node("ABSOLUTE", nrm.outputs[2]), 0.55)
    across = math_node("ADD", math_node("MULTIPLY", upness, px),
                       math_node("MULTIPLY", math_node("SUBTRACT", 1.0, upness), pz))
    uvw = node("ShaderNodeCombineXYZ")
    link(py, uvw.inputs[0])
    link(across, uvw.inputs[1])

    def bricks(scale, width, height, mortar, seed):
        shift = node("ShaderNodeVectorMath", operation="ADD")
        link(uvw.outputs[0], shift.inputs[0])
        shift.inputs[1].default_value = (seed, seed * 0.37, 0)
        b = node("ShaderNodeTexBrick", offset=0.35, squash=0.7, squash_frequency=3)
        link(shift.outputs[0], b.inputs["Vector"])
        b.inputs["Color1"].default_value = (0, 0, 0, 1)
        b.inputs["Color2"].default_value = (1, 1, 1, 1)
        b.inputs["Scale"].default_value = scale
        b.inputs["Mortar Size"].default_value = mortar
        b.inputs["Mortar Smooth"].default_value = 0.15
        b.inputs["Brick Width"].default_value = width
        b.inputs["Row Height"].default_value = height
        return b

    def noise(scale, detail=8.0, stretch=None):
        t = node("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value = scale
        t.inputs["Detail"].default_value = detail
        if stretch:
            v = node("ShaderNodeVectorMath", operation="MULTIPLY")
            link(geo.outputs["Position"], v.inputs[0])
            v.inputs[1].default_value = stretch
            link(v.outputs[0], t.inputs["Vector"])
        else:
            link(geo.outputs["Position"], t.inputs["Vector"])
        return t.outputs["Fac"]

    colour = node("ShaderNodeRGB")
    colour.outputs[0].default_value = srgb(base)
    colour = colour.outputs[0]
    rough_s = math_node("ADD", rough, 0.0)
    metal_s = math_node("ADD", metal, 0.0)
    height = math_node("ADD", 0.0, 0.0)

    if livery:
        blue, yellow, dark = srgb("#0077BE"), srgb("#FFC400"), srgb("#23282F")
        # Swept blue flank band, a yellow pinstripe above it, dark belly.
        band = math_node("ADD", pz, math_node("MULTIPLY", py, 0.045))
        in_band = math_node("MULTIPLY", math_node("GREATER_THAN", band, -0.16), math_node("LESS_THAN", band, 0.12))
        stripe = math_node("MULTIPLY", math_node("GREATER_THAN", band, 0.15), math_node("LESS_THAN", band, 0.2))
        belly = math_node("LESS_THAN", band, -0.3)
        colour = mix(in_band, colour, blue)
        colour = mix(stripe, colour, yellow)
        colour = mix(belly, colour, dark)
        ax = math_node("ABSOLUTE", px)
        tip = math_node("MULTIPLY", math_node("GREATER_THAN", ax, 2.35), math_node("LESS_THAN", ax, 2.62))
        tip2 = math_node("MULTIPLY", math_node("GREATER_THAN", ax, 2.7), math_node("LESS_THAN", ax, 2.78))
        colour = mix(tip, colour, blue)
        colour = mix(tip2, colour, yellow)

    if panels:
        large = bricks(1.0, 0.92, 0.42, 0.007, 3.1)
        small = bricks(2.6, 0.75, 0.36, 0.006, 7.7)
        gate = math_node("GREATER_THAN", noise(1.3, 2.0), 0.5)
        small_line = math_node("MULTIPLY", small.outputs["Fac"], gate)
        lines = math_node("MAXIMUM", large.outputs["Fac"], small_line)
        tint = math_node("MULTIPLY_ADD", large.outputs["Color"], 0.2, 0.84)
        tint = math_node("ADD", tint, math_node("MULTIPLY", math_node("MULTIPLY", small.outputs["Color"], gate), 0.1))
        grey = node("ShaderNodeCombineColor")
        for i in range(3):
            link(tint, grey.inputs[i])
        colour = mix(1.0, colour, grey.outputs[0], "MULTIPLY")
        colour = mix(math_node("MULTIPLY", lines, 0.82), colour, (0.012, 0.014, 0.018, 1))
        rough_s = math_node("ADD", rough_s, math_node("MULTIPLY_ADD", small.outputs["Color"], 0.16, -0.06))
        height = math_node("MULTIPLY", math_node("SUBTRACT", 1.0, lines), panels)
        height = math_node("ADD", height, math_node("MULTIPLY", large.outputs["Color"], panels * 0.25))

    if cells:
        grid = bricks(5.0, 0.5, 0.5, 0.018, 0.4)
        colour = mix(grid.outputs["Color"], colour, srgb("#0A3D73"))
        colour = mix(grid.outputs["Fac"], colour, srgb("#9BA7B2"))
        height = math_node("MULTIPLY", grid.outputs["Fac"], 0.4)

    if wear:
        streak = noise(3.0, 10.0, (2.2, 0.35, 2.2))
        grime = node("ShaderNodeMapRange")
        link(streak, grime.inputs[0])
        grime.inputs[1].default_value, grime.inputs[2].default_value = 0.5, 0.78
        colour = mix(math_node("MULTIPLY", grime.outputs[0], wear), colour, srgb("#2A2622"))
        rough_s = math_node("ADD", rough_s, math_node("MULTIPLY", grime.outputs[0], 0.25))
        # Bare metal where a bevelled normal departs from the surface normal: real edges only.
        soft = node("ShaderNodeBevel", samples=6)
        soft.inputs["Radius"].default_value = 0.022
        facing = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        link(soft.outputs[0], facing.inputs[0])
        link(geo.outputs["Normal"], facing.inputs[1])
        edge = node("ShaderNodeMapRange")
        link(math_node("SUBTRACT", 1.0, facing.outputs["Value"]), edge.inputs[0])
        edge.inputs[1].default_value, edge.inputs[2].default_value = 0.03, 0.12
        chips = math_node("MULTIPLY", edge.outputs[0], math_node("GREATER_THAN", noise(16.0, 6.0), 0.52))
        colour = mix(chips, colour, srgb("#A9AFB6"))
        metal_s = math_node("MAXIMUM", metal_s, chips)

    clamp = node("ShaderNodeClamp")
    link(rough_s, clamp.inputs[0])
    clamp.inputs[1].default_value = 0.06
    rough_s = clamp.outputs[0]

    bevel = node("ShaderNodeBevel", samples=8)
    bevel.inputs["Radius"].default_value = 0.018
    bump = node("ShaderNodeBump")
    bump.inputs["Distance"].default_value = 0.012
    link(height, bump.inputs["Height"])
    link(bevel.outputs[0], bump.inputs["Normal"])

    emission = node("ShaderNodeRGB")
    emission.outputs[0].default_value = srgb(emit) if emit else (0, 0, 0, 1)

    bsdf = node("ShaderNodeBsdfPrincipled")
    link(colour, bsdf.inputs["Base Color"])
    link(rough_s, bsdf.inputs["Roughness"])
    link(metal_s, bsdf.inputs["Metallic"])
    link(bump.outputs[0], bsdf.inputs["Normal"])
    link(emission.outputs[0], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 3.0 if emit else 0.0
    out = node("ShaderNodeOutputMaterial")
    link(bsdf.outputs[0], out.inputs[0])
    probe = node("ShaderNodeEmission")
    channels[name] = dict(mat=mat, out=out, bsdf=bsdf, probe=probe, colour=colour,
                          rough=rough_s, metal=metal_s, emit=emission.outputs[0])
    return mat


HULL = make_material("hull", "#E6E9EC", 0.36, 0.0, panels=1.0, wear=0.55, livery=True)
DARK = make_material("dark", "#2B3037", 0.42, 0.85, panels=0.8, wear=0.35)
METAL = make_material("metal", "#8E949B", 0.28, 1.0, wear=0.5)
SCORCH = make_material("scorch", "#4A3A33", 0.5, 1.0, wear=0.8)
GLASS = make_material("glass", "#05090F", 0.07, 0.0)
GOLD = make_material("gold", "#FFC21A", 0.24, 1.0)
CELLS = make_material("cells", "#0B2A55", 0.18, 0.3, cells=True)
GLOW = make_material("glow", "#0A0A0A", 0.5, 0.0, emit="#6FD0FF")
LAMP = make_material("lamp", "#0A0A0A", 0.5, 0.0, emit="#FF3B30")

# ── Geometry helpers ─────────────────────────────────────────────────────────
parts = []


def finish(name, bm, mat, smooth=True, angle=35):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(angle))
    parts.append(ob)
    return ob


def loft(name, sections, mat, segments=32, transform=None, angle=35):
    """sections: (y, half_width, top, bottom, z, exponent)"""
    bm = bmesh.new()
    rings = []
    for y, w, top, bot, z, e in sections:
        ring = []
        for i in range(segments):
            t = 2 * math.pi * i / segments
            c, s = math.cos(t), math.sin(t)
            x = w * math.copysign(abs(c) ** (2 / e), c)
            h = (top if s > 0 else bot) * math.copysign(abs(s) ** (2 / e), s)
            v = Vector((x, y, z + h))
            ring.append(bm.verts.new(transform(v) if transform else v))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return finish(name, bm, mat, angle=angle)


def revolve(name, profile, mat, at, segments=32, squash=1.0):
    """profile: (radius, y) points revolved around the Y axis."""
    bm = bmesh.new()
    rings = [[bm.verts.new((at[0] + r * math.cos(2 * math.pi * i / segments), at[1] + y,
                            at[2] + squash * r * math.sin(2 * math.pi * i / segments)))
              for i in range(segments)] for r, y in profile]
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b[j], b[i]))
    return finish(name, bm, mat, angle=30)


def box(name, at, size, mat, taper=0.85):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.z > 0 else 1
        v.co = Vector((at[0] + v.co.x * size[0] * k, at[1] + v.co.y * size[1] * k, at[2] + v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(size) * 0.12, segments=1, affect="EDGES")
    return finish(name, bm, mat, angle=25)


def tube(name, points, radius, mat, segments=8):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = radius, max(0, segments // 4 - 1), True
    sp = curve.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    ob = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    return finish(name, bm, mat)


# ── Ship ─────────────────────────────────────────────────────────────────────
loft("fuselage", [
    (4.10, 0.05, 0.03, 0.03, -0.12, 2.2),
    (3.95, 0.17, 0.08, 0.08, -0.12, 2.3),
    (3.50, 0.34, 0.17, 0.15, -0.10, 2.5),
    (2.70, 0.52, 0.30, 0.24, -0.06, 2.8),
    (1.80, 0.66, 0.42, 0.33, -0.02, 3.0),
    (0.90, 0.76, 0.50, 0.40, 0.00, 3.2),
    (0.10, 0.84, 0.54, 0.44, 0.00, 3.4),
    (-0.15, 0.84, 0.54, 0.44, 0.00, 3.4),
    (-0.20, 0.79, 0.49, 0.40, 0.00, 3.4),
    (-0.32, 0.79, 0.49, 0.40, 0.00, 3.4),
    (-0.37, 0.88, 0.56, 0.46, 0.00, 3.4),
    (-1.50, 0.92, 0.56, 0.46, 0.00, 3.6),
    (-2.40, 0.80, 0.48, 0.40, 0.02, 3.6),
    (-2.75, 0.66, 0.40, 0.34, 0.03, 3.4),
], HULL, segments=48)

loft("canopy", [
    (2.75, 0.05, 0.03, 0.05, 0.20, 2.0),
    (2.55, 0.20, 0.13, 0.10, 0.20, 2.0),
    (2.10, 0.33, 0.29, 0.10, 0.22, 2.1),
    (1.55, 0.38, 0.38, 0.10, 0.25, 2.2),
    (1.05, 0.34, 0.35, 0.10, 0.30, 2.2),
    (0.70, 0.22, 0.24, 0.10, 0.34, 2.2),
], GLASS, segments=32, angle=60)
for y, w, h, z in ((2.10, 0.345, 0.305, 0.22), (1.55, 0.395, 0.395, 0.25), (1.05, 0.355, 0.365, 0.30)):
    tube("frame", [(w * math.cos(t), y, z + h * math.sin(t)) for t in np.linspace(0, math.pi, 17)], 0.018, DARK)
tube("frame", [(0, 2.68, 0.27), (0, 2.1, 0.52), (0, 1.55, 0.645), (0, 1.05, 0.665), (0, 0.72, 0.59)], 0.016, DARK)

# Spine with greebles
loft("spine", [(0.75, 0.16, 0.10, 0.1, 0.50, 3), (0.4, 0.24, 0.19, 0.1, 0.50, 4), (-1.9, 0.24, 0.17, 0.1, 0.50, 4),
               (-2.5, 0.14, 0.10, 0.1, 0.44, 3)], DARK, segments=24)
rng = np.random.default_rng(22)
for i in range(16):
    y = 0.25 - i * 0.155
    box("greeble", (rng.uniform(-0.09, 0.09), y, 0.69), (rng.uniform(0.1, 0.26), rng.uniform(0.07, 0.13), rng.uniform(0.05, 0.12)),
        [DARK, METAL, HULL][rng.integers(3)])
for s in (-1, 1):
    tube("pipe", [(s * 0.29, 0.3, 0.53), (s * 0.33, 0.1, 0.55), (s * 0.33, -1.6, 0.56), (s * 0.27, -2.2, 0.5)], 0.028, METAL)
    tube("pipe", [(s * 0.37, -0.45, 0.55), (s * 0.4, -0.6, 0.56), (s * 0.4, -1.4, 0.56), (s * 0.36, -1.7, 0.55)], 0.02, GOLD)
    for i in range(7):
        box("rib", (s * 0.88, -0.62 - i * 0.13, 0.2), (0.07, 0.06, 0.24), DARK, 0.9)

# Wings: thin swept lofts, slightly drooped, then winglets
for s in (-1, 1):
    def wing_point(span, chord, thick):
        return span, chord, thick
    bm = bmesh.new()
    rings = []
    for span, front, back, thick, z in ((0.70, 0.55, -2.35, 0.13, -0.02), (1.45, -0.25, -2.45, 0.10, -0.08),
                                        (2.30, -1.10, -2.65, 0.07, -0.17), (3.05, -1.80, -2.80, 0.045, -0.26)):
        chord = front - back
        profile = [(0, 0), (.04, .55), (.18, 1), (.5, .95), (.85, .45), (1, .08), (1, -.08), (.85, -.4), (.5, -.75), (.18, -.8), (.04, -.45)]
        rings.append([bm.verts.new((s * span, front - u * chord, z + v * thick)) for u, v in profile])
    for a, b in zip(rings, rings[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[-1])
    finish("wing", bm, HULL, angle=28)
    # Radiator / solar inlay on the upper wing
    bm = bmesh.new()
    quad = [(1.62, -0.85, 0.005), (2.18, -1.36, -0.058), (2.18, -2.28, -0.105), (1.62, -2.12, -0.02)]
    top = [bm.verts.new((s * x, y, z + 0.022)) for x, y, z in quad]
    low = [bm.verts.new((s * x, y, z - 0.08)) for x, y, z in quad]
    bm.faces.new(top)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((top[i], top[j], low[j], low[i]))
    finish("cells", bm, CELLS, smooth=False)
    # Winglet
    bm = bmesh.new()
    rings = []
    for x, z, front, back, th in ((3.03, -0.42, -1.95, -2.85, .035), (3.07, -0.2, -1.78, -2.85, .045),
                                  (3.14, 0.12, -2.05, -2.95, .035), (3.26, 0.55, -2.55, -3.10, .02)):
        c = front - back
        rings.append([bm.verts.new((s * x + dx * th, front - u * c, z)) for u, dx in ((0, 0), (.2, 1), (.7, .8), (1, 0), (.7, -.8), (.2, -1))])
    for a, b in zip(rings, rings[1:]):
        for i in range(6):
            j = (i + 1) % 6
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    finish("winglet", bm, HULL, angle=30)
    box("lamp", (s * 3.27, -2.86, 0.56), (0.04, 0.2, 0.04), LAMP if s < 0 else GLOW)

    # Engine nacelle, intake and nozzle
    at = (s * 1.28, 0, -0.02)
    revolve("nacelle", [(.27, -.02), (.33, .02), (.36, -.06), (.40, -.5), (.41, -1.0), (.41, -1.06), (.385, -1.08), (.385, -1.18),
                        (.41, -1.2), (.41, -2.1), (.37, -2.55), (.33, -2.72)], HULL, at)
    revolve("intake", [(.27, -.02), (.25, -.12), (.23, -.42), (.0001, -.42)], DARK, at)
    revolve("spike", [(.0001, .16), (.07, .02), (.14, -.2), (.15, -.42)], METAL, at)
    for i in range(12):
        a = 2 * math.pi * i / 12
        tube("vane", [(at[0] + .14 * math.cos(a), -.3, at[2] + .14 * math.sin(a)), (at[0] + .24 * math.cos(a), -.3, at[2] + .24 * math.sin(a))], .012, METAL, 4)
    revolve("nozzle", [(.33, -2.72), (.35, -2.74), (.35, -2.8), (.31, -2.82), (.33, -2.95), (.35, -3.2), (.335, -3.2), (.30, -2.95), (.24, -2.8)], SCORCH, at)
    revolve("burner", [(.24, -2.8), (.0001, -2.78)], GLOW, at)
    for i in range(10):
        a = 2 * math.pi * i / 10
        tube("petal", [(at[0] + r * math.cos(a), y, at[2] + r * math.sin(a)) for r, y in ((.325, -2.84), (.345, -2.97), (.362, -3.19))], .016, METAL, 4)

    # RCS blocks and sensor stubs
    for y, x, z in ((2.55, 0.52, 0.0), (-2.2, 0.80, 0.30)):
        box("rcs", (s * x, y, z), (0.10, 0.17, 0.11), DARK)
        for dy in (-0.045, 0.045):
            revolve("rcsnoz", [(.012, .01), (.028, -.03), (.02, -.03)], METAL, (s * (x + 0.055), y + dy, z + 0.055), 10)
    tube("probe", [(s * 0.2, 3.7, -0.14), (s * 0.24, 4.15, -0.15), (s * 0.24, 4.62, -0.15)], 0.012, METAL, 6)

# Main engine
revolve("main", [(.46, -2.7), (.47, -2.78), (.47, -2.88), (.41, -2.9), (.43, -3.05), (.47, -3.4), (.45, -3.4), (.39, -3.05), (.3, -2.86)], SCORCH, (0, 0, 0.03), 40, 0.78)
revolve("mainburner", [(.3, -2.86), (.0001, -2.84)], GLOW, (0, 0, 0.03), 40, 0.78)

# Tail fin, dish, mast and the little golden bell under the nose
bm = bmesh.new()
rings = []
for z, front, back, th in ((0.5, -1.25, -2.65, .05), (0.95, -1.8, -2.75, .038), (1.42, -2.4, -2.98, .018)):
    c = front - back
    rings.append([bm.verts.new((dx * th, front - u * c, z)) for u, dx in ((0, 0), (.2, 1), (.7, .8), (1, 0), (.7, -.8), (.2, -1))])
for a, b in zip(rings, rings[1:]):
    for i in range(6):
        j = (i + 1) % 6
        bm.faces.new((a[i], a[j], b[j], b[i]))
bm.faces.new(rings[-1])
finish("fin", bm, HULL, angle=30)
tube("mast", [(0.12, -0.2, 0.7), (0.12, -0.24, 1.12)], 0.012, METAL, 6)
box("beacon", (0.12, -0.24, 1.13), (0.035, 0.035, 0.05), LAMP)
revolve("bell", [(.0001, .15), (.06, .137), (.11, .10), (.14, .05), (.15, 0.012), (.162, .012), (.162, -.012), (.15, -.012), (.14, -.05), (.11, -.10), (.06, -.137), (.0001, -.15)],
        GOLD, (0, 3.12, -0.37), 28)
box("belly", (0, -0.9, -0.47), (0.7, 1.9, 0.14), DARK, 1.0)
for i in range(6):
    box("vent", (0, -0.2 - i * 0.28, -0.555), (0.5, 0.1, 0.05), METAL)

# ── Join, unwrap, bake ───────────────────────────────────────────────────────
bpy.ops.object.select_all(action="DESELECT")
for ob in parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
ship = bpy.context.view_layer.objects.active
ship.name = "Ship"
print("triangles:", sum(len(p.vertices) - 2 for p in ship.data.polygons))
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.quads_convert_to_tris()
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0025, area_weight=0.0)
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.002, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")

scene.render.bake.margin = 6


def bake(name, kind, socket=None, samples=8, colour=False):
    img = bpy.data.images.new(name, SIZE, SIZE, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for ch in channels.values():
        nt = ch["mat"].node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.nodes.active = tex
        for link in list(ch["out"].inputs[0].links):
            nt.links.remove(link)
        if socket:
            for link in list(ch["probe"].inputs[0].links):
                nt.links.remove(link)
            nt.links.new(ch[socket], ch["probe"].inputs[0])
            nt.links.new(ch["probe"].outputs[0], ch["out"].inputs[0])
        else:
            nt.links.new(ch["bsdf"].outputs[0], ch["out"].inputs[0])
    scene.cycles.samples = samples
    bpy.ops.object.bake(type=kind)
    print("baked", name)
    return img


base_img = bake("ship_base", "EMIT", "colour", 16, True)
rough_img = bake("ship_rough", "EMIT", "rough", 8)
metal_img = bake("ship_metal", "EMIT", "metal", 8)
emit_img = bake("ship_emit", "EMIT", "emit", 4, True)
normal_img = bake("ship_normal", "NORMAL", None, 24)
ao_img = bake("ship_ao", "AO", None, 64)


def pixels(img):
    buf = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape(-1, 4)


orm = np.ones((SIZE * SIZE, 4), np.float32)
orm[:, 0], orm[:, 1], orm[:, 2] = pixels(ao_img)[:, 0], pixels(rough_img)[:, 0], pixels(metal_img)[:, 0]
orm_img = bpy.data.images.new("ship_orm", SIZE, SIZE)
orm_img.colorspace_settings.name = "Non-Color"
orm_img.pixels.foreach_set(orm.ravel())
orm_img.update()
for img in (base_img, orm_img, normal_img, emit_img):
    img.filepath_raw = str(OUT / f"{img.name}.png")
    img.file_format = "PNG"
    img.save()

# ── Final single material + export ───────────────────────────────────────────
final = bpy.data.materials.new("Ship")
final.use_nodes = True
nt = final.node_tree
bsdf = nt.nodes["Principled BSDF"]


def tex(img):
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    return t


nt.links.new(tex(base_img).outputs[0], bsdf.inputs["Base Color"])
sep = nt.nodes.new("ShaderNodeSeparateColor")
nt.links.new(tex(orm_img).outputs[0], sep.inputs[0])
nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])
nmap = nt.nodes.new("ShaderNodeNormalMap")
nt.links.new(tex(normal_img).outputs[0], nmap.inputs["Color"])
nt.links.new(nmap.outputs[0], bsdf.inputs["Normal"])
nt.links.new(tex(emit_img).outputs[0], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0
group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
settings = nt.nodes.new("ShaderNodeGroup")
settings.node_tree = group
nt.links.new(sep.outputs[0], settings.inputs[0])
ship.data.materials.clear()
ship.data.materials.append(final)
for p in ship.data.polygons:
    p.material_index = 0
bpy.ops.export_scene.gltf(filepath=str(OUT / "ship-raw.glb"), export_format="GLB", use_selection=True,
                          export_yup=True, export_apply=True, export_tangents=False)

# ── Preview renders (for checking the model, not shipped) ────────────────────
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.03, 0.045, 0.07, 1)
scene.world = world
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.angle = 4.5, 0.02
sun.rotation_euler = (0.7, 0.5, 0.4)
scene.collection.objects.link(sun)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 50
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.resolution_x, scene.render.resolution_y = 1200, 700
scene.cycles.samples = 40
for i, loc in enumerate(((-6.5, -8, 4.2), (6.5, 8, 2.6))):
    cam.location = loc
    cam.rotation_euler = (Vector((0, 0.2, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(OUT / f"preview{i}.png")
    bpy.ops.render.render(write_still=True)
print("done")

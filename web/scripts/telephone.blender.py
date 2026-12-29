"""Rend un téléphone de face, écran percé : la conversation HTML se glisse derrière.

blender -b -P web/scripts/telephone.blender.py -- <fichier.png> [hauteur en px] [échantillons]
Objet original, sans marque. Unités : millimètres / 10.
"""
import math
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1 :]
out, height, samples = args[0], int((args + ["1800"])[1]), int((args + ["", "96"])[2] if len(args) > 2 else 96)

W, H, R = 7.4, 15.4, 1.32  # boîtier
RIM, BEZEL = 0.17, 0.17  # tranche visible, puis bord noir
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def linear(value):
    c = [int(value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def material(name, color, metallic, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    b = mat.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = linear(color)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    return mat


titane = material("titane", "#93A7B2", 1, 0.3)
noir = material("noir", "#050607", 0, 0.16)
bouton = material("bouton", "#7F939E", 1, 0.34)
verre = material("verre", "#0B1420", 0.3, 0.05)


def outline(inset):
    """Rectangle à coins continus (squircle) : la courbure entre et sort en douceur."""
    w, h, r = W / 2 - inset, H / 2 - inset, (R - inset * 0.92) * 1.28
    pts, n = [], 2.55
    for q, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for i in range(41):
            t = i / 40 * math.pi / 2
            c, s = math.cos(t) ** (2 / n), math.sin(t) ** (2 / n)
            if q % 2:
                c, s = math.sin(t) ** (2 / n), math.cos(t) ** (2 / n)
            pts.append((sx * (w - r + r * c), sy * (h - r + r * s), 0))
    return pts


def ring(name, outer, inner, depth, bevel, z, mat):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions, data.fill_mode = "2D", "BOTH"
    data.extrude, data.bevel_depth, data.bevel_resolution = depth, bevel, 10
    for inset in (outer, inner):
        pts = outline(inset)
        sp = data.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts):
            p.co = (*co, 1)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, data)
    ob.location.z = z
    data.materials.append(mat)
    scene.collection.objects.link(ob)


ring("tranche", 0.1, RIM + 0.02, 0.3, 0.1, 0, titane)
ring("bord", RIM, RIM + BEZEL, 0.02, 0.012, 0.33, noir)


def box(x, y, h):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, -0.05))
    ob = bpy.context.object
    ob.scale = (0.16, h, 0.26)
    bpy.ops.object.transform_apply(scale=True)
    mod = ob.modifiers.new("arrondi", "BEVEL")
    mod.width, mod.segments = 0.05, 5
    ob.data.materials.append(bouton)


for x, y, h in [(-W / 2, 4.35, 0.62), (-W / 2, 3.05, 1.1), (-W / 2, 1.65, 1.1), (W / 2, 2.5, 1.75)]:
    box(x, y, h)

# Capteur avant : un disque de verre et son reflet.
for radius, z, mat in [(0.19, 0.34, noir), (0.095, 0.37, verre)]:
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=0.03, vertices=96, location=(0, H / 2 - 0.78, z))
    bpy.context.object.data.materials.append(mat)


def area(location, energy, sx, sy, color):
    data = bpy.data.lights.new("aire", "AREA")
    data.shape, data.size, data.size_y = "RECTANGLE", sx, sy
    data.energy, data.color = energy, linear(color)[:3]
    ob = bpy.data.objects.new("aire", data)
    ob.location = location
    ob.rotation_euler = (-ob.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)


area((-11, 5, 9), 1500, 3, 16, "#FFFFFF")
area((12, -2, 7), 900, 2, 14, "#CFE6F4")
area((0, 14, 8), 700, 14, 2, "#FFFFFF")
area((0, -14, 6), 260, 12, 2, "#7CC4E8")
world = bpy.data.worlds.new("monde")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = linear("#B9CBD4")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.45
scene.world = world

cam_data = bpy.data.cameras.new("camera")
cam_data.type, cam_data.ortho_scale = "ORTHO", H + 0.1
cam = bpy.data.objects.new("camera", cam_data)
cam.location = (0, 0, 30)
scene.collection.objects.link(cam)
scene.camera = cam

r = scene.render
r.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
r.film_transparent = True
r.resolution_y = height
r.resolution_x = round(height * (W + 0.26) / (H + 0.1))
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
scene.view_settings.view_transform = "Standard"
r.filepath = out
bpy.ops.render.render(write_still=True)

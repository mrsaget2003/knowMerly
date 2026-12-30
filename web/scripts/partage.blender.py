"""Rend l'image de partage : le logo devenu une lampe, sa lumière tenue dans le creux, devant une fenêtre ronde, la nuit.

blender -b -P web/scripts/partage.blender.py -- <fichier.png> [largeur=2400] [échantillons=96]
La fenêtre sort transparente : partage.html glisse les montagnes derrière et pose le texte à gauche.
Géométrie du logo : branding/logos/creux/symbole-bleu.svg. Unités : centimètres. Objets originaux.
"""
import math
import sys

import bpy
import mathutils

args = sys.argv[sys.argv.index("--") + 1 :]
out = args[0]
largeur, samples = (int(a) for a in (args[1:3] + ["2400", "96"][len(args) - 1 :])[:2])

LARGE, HAUT = 50.0, 50.0 * 630 / 1200  # ce que voit la caméra, au niveau du logo
S = 7.8 / 44  # une unité du logo
CX, CY = 49.03, 47.01  # centre de la courbe
RE, RI, POINT = 44 * S, 33 * S, 15.4 * S
Y = RE  # la courbe est posée sur la table
MUR, FENETRE, FY = -8.0, 10.4, 10.0
CAM, OEIL = 95.0, 13.0
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def linear(value):
    c = [int(value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def material(name, color, roughness, emission=0.0, grain=None, bump=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    n, l = mat.node_tree.nodes, mat.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = linear(color)
    b.inputs["Roughness"].default_value = roughness
    if emission:
        b.inputs["Emission Color"].default_value = linear(color)
        b.inputs["Emission Strength"].default_value = emission
    if grain or bump:
        coord, mapping, noise = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise")
        mapping.inputs["Scale"].default_value = grain[1] if grain else (0.5, 0.5, 0.5)
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.0, 9
        l.new(coord.outputs["Object"], mapping.inputs[0])
        l.new(mapping.outputs[0], noise.inputs["Vector"])
        if grain:
            ramp = n.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.32, 0.7
            ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = linear(grain[0]), linear(color)
            l.new(noise.outputs["Fac"], ramp.inputs[0])
            l.new(ramp.outputs[0], b.inputs["Base Color"])
        if bump:
            node = n.new("ShaderNodeBump")
            node.inputs["Strength"].default_value = bump
            l.new(noise.outputs["Fac"], node.inputs["Height"])
            l.new(node.outputs[0], b.inputs["Normal"])
    return mat


platre = material("platre", "#5E8AA0", 0.95, bump=0.12)
table = material("table", "#C9B299", 0.42, grain=("#A98F74", (0.035, 0.6, 0.9)), bump=0.04)
bleu = material("bleu", "#4F9BC0", 0.36)
cadre = material("cadre", "#2B5970", 0.4)
lueur = material("lueur", "#F4FBFF", 0.5, emission=9)


def shape(name, loops, depth, bevel, mat, location):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions, data.fill_mode = "2D", "BOTH"
    data.extrude, data.bevel_depth, data.bevel_resolution = depth, bevel, 10
    for pts in loops:
        sp = data.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts):
            p.co = (*co, 0, 1)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, data)
    ob.location = location
    data.materials.append(mat)
    scene.collection.objects.link(ob)


def tour(r, a0, a1, x=0.0, y=0.0, n=160):
    """Points d'un arc de cercle, angles en degrés."""
    return [(x + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), y + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n)]


rond = lambda r: tour(r, 0, 360, 0, FY, 256)
shape("mur", [[(-120, -40), (120, -40), (120, 80), (-120, 80)], rond(FENETRE)], 1.4, 0.25, platre, (0, 0, MUR - 1.65))
shape("cadre", [rond(FENETRE + 0.02), rond(FENETRE - 0.4)], 0.25, 0.08, cadre, (0, 0, MUR - 2.4))
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -1, MUR + 50))
bpy.context.object.scale = (240, 2, 100)
bpy.context.object.data.materials.append(table)

# La courbe du logo : un demi-cercle penché de 18 degrés, aux bouts ronds.
b = 0.35
RM, RB = (RE + RI) / 2, (RE - RI) / 2 - b
bout = lambda a, d: tour(RB, d, d + 180, RM * math.cos(math.radians(a)), RM * math.sin(math.radians(a)), 32)
courbe = tour(RE - b, 198, 378) + bout(378, 18) + tour(RI + b, 378, 198) + bout(198, 198 - 180)
shape("courbe", [courbe], 1.15, b, bleu, (0, Y, 0))
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=POINT, location=((47.28 - CX) * S, Y + (CY - 41.63) * S, 0))
bpy.ops.object.shade_smooth()
bpy.context.object.data.materials.append(lueur)

# La lune entre par la fenêtre ; une aire bleue garde le mur lisible derrière le texte.
sun = bpy.data.lights.new("lune", "SUN")
sun.energy, sun.angle, sun.color = 1.1, 0.03, linear("#A9CFE6")[:3]
ob = bpy.data.objects.new("lune", sun)
ob.rotation_euler = mathutils.Vector((-0.42, -0.78, 1.0)).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(ob)


def area(location, target, energy, sx, sy, color):
    data = bpy.data.lights.new("aire", "AREA")
    data.shape, data.size, data.size_y = "RECTANGLE", sx, sy
    data.energy, data.color = energy, linear(color)[:3]
    o = bpy.data.objects.new("aire", data)
    o.location = location
    o.rotation_euler = (mathutils.Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)


area((-46, 50, 60), (-8, 8, -4), 9000, 46, 34, "#7FB4D2")
area((30, 16, 48), (0, 6, 0), 5200, 16, 24, "#A6D3EC")
world = bpy.data.worlds.new("monde")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = linear("#0E2733")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.4
scene.world = world

# Le logo est dans le tiers droit ; le décentrement garde la caméra parallèle au mur.
cam_data = bpy.data.cameras.new("camera")
cam_data.sensor_fit, cam_data.sensor_width = "HORIZONTAL", 36
cam_data.lens, cam_data.clip_end = 36 * CAM / LARGE, 1000
cam_data.shift_x, cam_data.shift_y = -10.2 / LARGE, (9.0 - OEIL) / LARGE
cam_data.dof.use_dof, cam_data.dof.focus_distance, cam_data.dof.aperture_fstop = True, CAM, 0.5
cam = bpy.data.objects.new("camera", cam_data)
cam.location = (0, OEIL, CAM)
scene.collection.objects.link(cam)
scene.camera = cam

r = scene.render
r.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = samples, True
scene.cycles.use_adaptive_sampling, scene.cycles.adaptive_threshold = True, 0.02
scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 6, 3
r.film_transparent = True
r.resolution_x, r.resolution_y = largeur, round(largeur * 630 / 1200)
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Base Contrast"
scene.view_settings.exposure = 0.35
r.filepath = out
bpy.ops.render.render(write_still=True)

"""Rend la pièce du haut de page : un téléphone posé dans « le creux », devant une fenêtre ronde ouverte sur les montagnes.

blender -b -P web/scripts/fenetre.blender.py -- <fichier.png> <jour|nuit> <large|haut> [hauteur du téléphone en px] [échantillons]
La fenêtre sort transparente : le paysage se glisse derrière. Le téléphone est au centre exact de l'image, de face.
L'image fait 3,4 × 1,9 téléphones (large) ou 1,9 × 2,5 (haut) : Hero.module.css s'appuie sur ces proportions. Unités : centimètres. Objets originaux.
"""
import math
import random
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1 :]
out, nuit = args[0], args[1] == "nuit"
haut = args[2] == "haut"
taille, samples = int((args + ["700"])[3]) if len(args) > 3 else 700, int(args[4]) if len(args) > 4 else 64

P = 15.5  # hauteur du téléphone, marge du rendu comprise
IW, IH = (1.9 * P, 2.5 * P) if haut else (3.4 * P, 1.9 * P)
SOL, FOND = -10.2, -12.0  # hauteur de la table, position du mur
CAM, HAUT = 110.0, 10.0  # recul et hauteur de la caméra
random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def linear(value):
    c = [int(value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def material(name, color, roughness=0.6, metallic=0.0, emission=0.0, grain=None, bump=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    n, l = mat.node_tree.nodes, mat.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = linear(color)
    b.inputs["Metallic"].default_value = metallic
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


platre = material("platre", "#E9F2F8", 0.95, bump=0.12)
table = material("table", "#C9B299", 0.5, grain=("#B0967B", (0.035, 0.6, 0.9)), bump=0.04)
arc = material("arc", "#2B5970", 0.42)
titane = material("titane", "#93A7B2", 0.3, 1)
noir = material("noir", "#050607", 0.16)
ecran = material("ecran", "#0A0A0A" if nuit else "#FFFFFF", 0.3, emission=0.0 if nuit else 0.9)
papier = material("papier", "#F3F1EA", 0.9)
faience = material("faience", "#EEF4F7", 0.22)
feuille = material("feuille", "#5F8794", 0.55)
tige = material("tige", "#6E7F78", 0.7)


def link(ob, *mats):
    for m in mats:
        ob.data.materials.append(m)
    scene.collection.objects.link(ob)
    return ob


def shape(name, loops, depth, bevel, mat, location=(0, 0, 0), rotation=(0, 0, 0)):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions, data.fill_mode = "2D", "BOTH"
    data.extrude, data.bevel_depth, data.bevel_resolution = depth, bevel, 8
    for pts in loops:
        sp = data.splines.new("POLY")
        sp.points.add(len(pts) - 1)
        for p, co in zip(sp.points, pts):
            p.co = (co[0], co[1], 0, 1)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, data)
    ob.location, ob.rotation_euler = location, rotation
    return link(ob, mat)


def squircle(w, h, r, n=2.55, steps=41):
    pts = []
    for q, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for i in range(steps):
            t = i / (steps - 1) * math.pi / 2
            c, s = math.cos(t) ** (2 / n), math.sin(t) ** (2 / n)
            if q % 2:
                c, s = s, c
            pts.append((sx * (w / 2 - r + r * c), sy * (h / 2 - r + r * s)))
    return pts


circle = lambda r, x=0, y=0, n=256: [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def lathe(name, profile, mat, location, steps=128):
    verts, faces, n = [], [], len(profile)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        verts += [(r * math.cos(a), y, r * math.sin(a)) for r, y in profile]
    for i in range(steps):
        for j in range(n - 1):
            a, b = i * n + j, ((i + 1) % steps) * n + j
            faces.append((a, a + 1, b + 1, b))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.shade_smooth()
    ob = bpy.data.objects.new(name, mesh)
    ob.location = location
    return link(ob, mat)


def box(name, size, location, mat, bevel=0.08, turn=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    ob = bpy.context.object
    ob.name, ob.scale = name, size
    bpy.ops.object.transform_apply(scale=True)
    ob.rotation_euler.y = turn
    mod = ob.modifiers.new("arrondi", "BEVEL")
    mod.width, mod.segments = bevel, 4
    ob.data.materials.append(mat)
    return ob


# La table, et le mur percé d'un rond.
box("table", (160, 2, 110), (0, SOL - 1, FOND + 54), table, 0.02)
R, CY = 11.5, 0.7
shape("mur", [[(-90, -40), (90, -40), (90, 70), (-90, 70)], circle(R, 0, CY)], 1.6, 0.25, platre, (0, 0, FOND - 1.6))
shape("cadre", [circle(R + 0.02, 0, CY), circle(R - 0.42, 0, CY)], 0.25, 0.08, arc, (0, 0, FOND - 2.6))

# Le téléphone, comme dans telephone.blender.py. Le vrai contenu se pose par-dessus, en HTML.
W, H, C = 7.4, 15.4, 1.32
ring = lambda i: squircle(W - 2 * i, H - 2 * i, (C - i * 0.92) * 1.28)
shape("tranche", [ring(0.1)], 0.3, 0.1, titane, (0, 0, -0.35))
shape("bord", [ring(0.17)], 0.02, 0.012, noir, (0, 0, 0.0))
shape("ecran", [ring(0.34)], 0.005, 0, ecran, (0, 0, 0.03))

# Le creux : l'arc du logo porte le téléphone.
ri, re = 4.6, 5.75
yc = SOL + re
a0, a1 = math.radians(196), math.radians(344)
steps = [a0 + (a1 - a0) * i / 90 for i in range(91)]
rm, rr = (ri + re) / 2, (re - ri) / 2
cap = lambda a, s: [(rm * math.cos(a) + rr * math.cos(a + s * math.pi * i / 16 + (0 if s > 0 else math.pi)), rm * math.sin(a) + rr * math.sin(a + s * math.pi * i / 16 + (0 if s > 0 else math.pi))) for i in range(1, 16)]
creux = [(re * math.cos(a), re * math.sin(a)) for a in steps] + cap(a1, 1) + [(ri * math.cos(a), ri * math.sin(a)) for a in reversed(steps)] + [(rm * math.cos(a0) + rr * math.cos(a0 + math.pi + math.pi * i / 16), rm * math.sin(a0) + rr * math.sin(a0 + math.pi + math.pi * i / 16)) for i in range(1, 16)]
shape("creux", [creux], 1.25, 0.12, arc, (0, yc, -0.35))


# À gauche : trois livres et une tasse. À droite : un vase et quelques branches.
def book(x, y, z, w, h, d, color, turn):
    cover = material("livre" + color, color, 0.7, bump=0.05)
    for dy in (-h / 2 + 0.09, h / 2 - 0.09):
        box("plat", (w, 0.18, d), (x, y + dy, z), cover, 0.05, turn)
    c, s = math.cos(turn), math.sin(turn)
    box("pages", (w - 0.35, h - 0.34, d - 0.5), (x, y, z), papier, 0.02, turn)
    # le dos regarde la caméra
    box("dos", (w, h, 0.22), (x + s * (d / 2 - 0.1), y, z + c * (d / 2 - 0.1)), cover, 0.1, turn)


y = SOL
for w, h, d, color, x, turn in [(13.2, 1.7, 9.4, "#2B5970", -15.6, 0.05), (12.2, 1.35, 8.8, "#DCEAF3", -15.2, -0.07), (11.0, 1.55, 8.2, "#7FA9BC", -15.9, 0.1)]:
    book(x, y + h / 2, -3.0, w, h, d, color, turn)
    y += h
cup = [(0.0, 0.0), (1.55, 0.0), (1.7, 0.12), (2.2, 1.4), (2.42, 2.6), (2.5, 3.7), (2.44, 3.78), (2.34, 3.7), (2.22, 2.6), (2.0, 1.4), (1.5, 0.4), (0.0, 0.3)]
lathe("tasse", cup, faience, (-16.6, y, -3.0))
bpy.ops.mesh.primitive_torus_add(major_radius=1.15, minor_radius=0.2, major_segments=64, minor_segments=20, location=(-13.95, y + 2.0, -3.0))
bpy.context.object.data.materials.append(faience)
bpy.ops.object.shade_smooth()

vase = [(0.0, 0.0), (2.0, 0.0), (2.5, 0.4), (3.0, 1.8), (3.05, 3.1), (2.6, 4.6), (1.7, 5.9), (1.15, 6.8), (1.1, 7.5), (1.35, 7.95), (1.2, 7.95), (0.95, 7.5), (1.0, 6.8), (1.5, 5.9)]
VX, VZ = 16.4, -3.4
lathe("vase", vase, faience, (VX, SOL, VZ))


def branch(points, count, size):
    data = bpy.data.curves.new("branche", "CURVE")
    data.dimensions, data.bevel_depth, data.resolution_u = "3D", 0.07, 24
    sp = data.splines.new("NURBS")
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    sp.use_endpoint_u, sp.order_u = True, 3
    link(bpy.data.objects.new("branche", data), tige)
    # feuilles rondes, par paires, plus petites vers le bout
    for i in range(count):
        t = 0.24 + 0.76 * i / (count - 1)
        k = t * (len(points) - 1)
        a = min(int(k), len(points) - 2)
        f = k - a
        x, y, z = (points[a][j] * (1 - f) + points[a + 1][j] * f for j in range(3))
        dx, dy = points[a + 1][0] - points[a][0], points[a + 1][1] - points[a][1]
        base = math.atan2(dy, dx)
        for side in (-1, 1):
            s = size * (1.12 - 0.62 * t) * random.uniform(0.85, 1.12)
            ang = base + side * random.uniform(0.85, 1.25)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=14, radius=1, location=(x + math.cos(ang) * s * 0.95, y + math.sin(ang) * s * 0.95, z + random.uniform(-0.35, 0.35)))
            ob = bpy.context.object
            ob.scale = (s, s * 0.72, 0.05)
            ob.rotation_euler = (random.uniform(-0.5, 0.5), random.uniform(-0.6, 0.6), ang)
            bpy.ops.object.shade_smooth()
            ob.data.materials.append(feuille)


top = SOL + 7.6
branch([(VX, top - 5, VZ), (VX + 0.2, top + 2, VZ), (VX - 1.6, top + 7.5, VZ + 0.6), (VX - 4.6, top + 12.4, VZ + 1)], 9, 1.15)
branch([(VX, top - 5, VZ), (VX + 0.5, top + 2, VZ), (VX + 2.6, top + 6.5, VZ - 0.4), (VX + 5.6, top + 9.6, VZ)], 8, 1.1)
branch([(VX, top - 5, VZ), (VX + 0.1, top + 2, VZ), (VX + 0.9, top + 8, VZ - 0.8), (VX + 0.6, top + 14.5, VZ - 1)], 10, 1.0)

# Lumière : le soleil (ou la lune) entre par la fenêtre, le rond se pose sur la table.
sun = bpy.data.lights.new("soleil", "SUN")
sun.energy, sun.angle = (0.9, 0.03) if nuit else (4.2, 0.02)
sun.color = linear("#A9CFE6" if nuit else "#FFF3E2")[:3]
ob = bpy.data.objects.new("soleil", sun)
import mathutils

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


k = 0.13 if nuit else 1.0
area((-46, 42, 62), (0, -4, -6), 52000 * k, 46, 34, "#8FB9D2" if nuit else "#F4F9FC")
area((52, 24, 46), (6, -4, -6), 15000 * k, 26, 34, "#6FA3C0" if nuit else "#DCEBF4")
area((0, CY, FOND - 10), (0, CY - 4, 20), 9000 * k, 26, 26, "#8CC0DC" if nuit else "#DDEFFA")
world = bpy.data.worlds.new("monde")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = linear("#0E2733" if nuit else "#C6DAE6")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.35 if nuit else 0.42
scene.world = world

# Caméra au-dessus du téléphone mais parallèle à lui : le décentrement montre la table sans déformer l'écran.
cam_data = bpy.data.cameras.new("camera")
cam_data.sensor_fit, cam_data.sensor_width = "HORIZONTAL", 36
cam_data.lens = 36 * CAM / IW
cam_data.shift_y = -HAUT / IW
cam_data.clip_end = 1000
cam_data.dof.use_dof, cam_data.dof.focus_distance, cam_data.dof.aperture_fstop = True, CAM, 0.45
cam = bpy.data.objects.new("camera", cam_data)
cam.location = (0, HAUT, CAM)
scene.collection.objects.link(cam)
scene.camera = cam

r = scene.render
r.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = samples, True
scene.cycles.use_adaptive_sampling, scene.cycles.adaptive_threshold = True, 0.02
scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 6, 3
r.film_transparent = True
r.resolution_x, r.resolution_y = round(taille * IW / P), round(taille * IH / P)
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Base Contrast"
scene.view_settings.exposure = 0.35 if nuit else 0.72
r.filepath = out
bpy.ops.render.render(write_still=True)

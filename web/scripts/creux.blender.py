"""Rend « Le creux » en 3D : ce qui pèse tombe, la courbe le retient, il redevient léger.

blender -b -P web/scripts/creux.blender.py -- <dossier de sortie> [images] [taille] [échantillons] [une seule image]
Géométrie reprise du logo (repère 100 × 100) : demi-cercle de rayon 38,5 et point de rayon 15,4.
"""
import math
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1 :]
out = args[0]
frames, size, samples = (int(a) for a in (args[1:4] + ["56", "640", "48"][len(args) - 1 :])[:3])
only = int(args[4]) if len(args) > 4 else None

U = 25.0
CX, CY = 48.94, 47.03  # centre de la courbe
BALL, TUBE, ARC = 15.4 / U, 5.5 / U, 38.5 / U
REST = (47.28 - CX) / U, -(41.63 - CY) / U  # place du point dans le logo
ROLL = (33 - 15.4) / U

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def linear(value):
    channels = [int(value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels] + [1]


def material(name, color, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = linear(color)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat, bsdf


clay, _ = material("courbe", "#3F7F9E", 0.42)
light, glow = material("point", "#2B5970", 0.5)

pivot = bpy.data.objects.new("pivot", None)
scene.collection.objects.link(pivot)

curve = bpy.data.curves.new("courbe", "CURVE")
curve.dimensions = "3D"
curve.bevel_depth = TUBE
curve.bevel_resolution = 16
spline = curve.splines.new("POLY")
N = 160
spline.points.add(N)
for i in range(N + 1):
    a = math.radians(180 + 180 * i / N)
    spline.points[i].co = (ARC * math.cos(a), 0, ARC * math.sin(a), 1)
arc = bpy.data.objects.new("courbe", curve)
curve.materials.append(clay)
arc.parent = pivot
scene.collection.objects.link(arc)


def sphere(name, radius, mat, location):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=radius, location=location)
    ob = bpy.context.object
    ob.name = name
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(mat)
    return ob


for side in (-1, 1):
    sphere("bout", TUBE, clay, (side * ARC, 0, 0)).parent = pivot
ball = sphere("point", BALL, light, (0, 0, 0))


def area(location, energy, extent, color):
    data = bpy.data.lights.new("aire", "AREA")
    data.energy, data.size, data.color = energy, extent, linear(color)[:3]
    ob = bpy.data.objects.new("aire", data)
    ob.location = location
    ob.rotation_euler = (-ob.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)


area((-3.5, -4.5, 5), 420, 4, "#FFFFFF")
area((4.5, -3, 1), 120, 3, "#7CC4E8")
area((1, 4, 3.5), 380, 3, "#DCEAF3")
bulb = bpy.data.lights.new("lueur", "POINT")
bulb.color, bulb.shadow_soft_size = linear("#DCEAF3")[:3], BALL
bulb_ob = bpy.data.objects.new("lueur", bulb)
scene.collection.objects.link(bulb_ob)

world = bpy.data.worlds.new("monde")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = linear("#DCEAF3")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
scene.world = world

target = bpy.data.objects.new("cible", None)
target.location = (0, 0, -0.02)
scene.collection.objects.link(target)
cam_data = bpy.data.cameras.new("camera")
cam_data.lens = 80
cam = bpy.data.objects.new("camera", cam_data)
scene.collection.objects.link(cam)
track = cam.constraints.new("TRACK_TO")
track.target, track.track_axis, track.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"
scene.camera = cam

smooth = lambda t: (lambda x: x * x * (3 - 2 * x))(min(1, max(0, t)))
mix = lambda a, b, t: a + (b - a) * t
DROP, LIFT = 0.2, 0.7
START = math.radians(38)
dark, pale = linear("#22485C"), linear("#A6DAF3")


def pose(t):
    turn = mix(math.radians(34), 0, smooth(t / 0.9))
    cam.location = (9.6 * math.sin(turn), -9.6 * math.cos(turn), mix(2.6, -0.02, smooth(t / 0.9)))
    s = max(0, t - DROP) / (LIFT - DROP)
    swing = math.exp(-3.2 * s) * math.cos(4.6 * math.pi * s)
    theta = START * swing * (1 - smooth((t - LIFT + 0.08) / 0.12))
    dip = -0.2 * math.exp(-7 * s) * math.sin(9 * s) if t > DROP else 0
    tilt = 18 + (16 * math.exp(-2.6 * s) * math.sin(4.6 * math.pi * s) if t > DROP else 0)
    pivot.location = (0, 0, dip)
    pivot.rotation_euler = (0, -math.radians(tilt), 0)
    if t < DROP:
        x, z = ROLL * math.sin(START), mix(3.6, -ROLL * math.cos(START), (t / DROP) ** 2)
    else:
        x, z = ROLL * math.sin(theta), -ROLL * math.cos(theta) + dip
    up = smooth((t - LIFT) / (1 - LIFT))
    x, z = mix(x, REST[0], up), mix(z, REST[1], up)
    ball.location = bulb_ob.location = (x, 0, z)
    glow.inputs["Base Color"].default_value = [mix(a, b, up) for a, b in zip(dark, pale)]
    glow.inputs["Emission Color"].default_value = linear("#8FD0F0")
    glow.inputs["Emission Strength"].default_value = 0.42 * up
    bulb.energy = 60 * up


r = scene.render
r.engine = "CYCLES"
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
r.film_transparent = True
r.resolution_x = r.resolution_y = size
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
r.use_persistent_data = True
scene.view_settings.view_transform = "Standard"
for i in range(frames) if only is None else [only]:
    pose(i / (frames - 1))
    r.filepath = f"{out}/{i:03d}.png"
    bpy.ops.render.render(write_still=True)

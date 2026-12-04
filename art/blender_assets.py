"""
Headless Blender 5.3 Cycles OptiX asset generator for Benjamin Lim's portfolio:
  - public/art/clasp.webp — Studio-lit machined brushed-brass swivel lanyard clasp
"""
import bpy
import bmesh
import math
import os

OUT_CLASP = r"d:\Builds\Portfolio\art\clasp_render.png"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles(res_x, res_y, samples=64):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = 'GPU'
    except Exception:
        scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Punchy'
    return scene


def make_pbr_mat(name, base_color, roughness=0.32, metallic=0.92):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def render_brass_clasp():
    clear_scene()
    scene = setup_cycles(300, 560, samples=64)

    # Brushed antique-brass PBR material with anisotropic micro-grain
    mat_brass = bpy.data.materials.new("Machined_Brass")
    mat_brass.use_nodes = True
    bsdf = mat_brass.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.78, 0.61, 0.34, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.96
    bsdf.inputs["Roughness"].default_value = 0.24
    if "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = 0.65

    mat_dark_brass = make_pbr_mat("Dark_Gunmetal_Brass", (0.16, 0.13, 0.10), roughness=0.32, metallic=0.92)

    # 1. Top rounded D-ring bail (receives lanyard cord) — full unclipped ring
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.38, minor_radius=0.075,
        major_segments=48, minor_segments=20,
        location=(0, 0, 0.85), rotation=(math.radians(90), 0, 0)
    )
    bail = bpy.context.active_object
    bail.scale = (1.10, 0.88, 1.0)
    bail.data.materials.append(mat_brass)
    bpy.ops.object.shade_smooth()

    # 2. Machined swivel collar barrel
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.22, depth=0.36, location=(0, 0, 0.42))
    collar = bpy.context.active_object
    bev = collar.modifiers.new("Bevel", 'BEVEL')
    bev.width = 0.03
    bev.segments = 4
    collar.data.materials.append(mat_dark_brass)
    bpy.ops.object.shade_smooth()

    # 3. Tapered machined clasp tongue body
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, -0.35))
    body = bpy.context.active_object
    body.scale = (0.52, 0.18, 1.25)
    bpy.ops.object.transform_apply(scale=True)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    for v in bm.verts:
        if v.co.z < 0:
            v.co.x *= 0.82
    bm.to_mesh(body.data)
    bm.free()
    bev2 = body.modifiers.new("Bevel", 'BEVEL')
    bev2.width = 0.045
    bev2.segments = 5
    body.data.materials.append(mat_brass)
    bpy.ops.object.shade_smooth()

    # 4. Recessed steel rivet pin in clasp face
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.09, depth=0.22, location=(0, 0, -0.02), rotation=(math.radians(90), 0, 0))
    rivet = bpy.context.active_object
    bev3 = rivet.modifiers.new("Bevel", 'BEVEL')
    bev3.width = 0.015
    bev3.segments = 3
    rivet.data.materials.append(mat_dark_brass)
    bpy.ops.object.shade_smooth()

    # Studio softbox lighting for luxury metallic highlights
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.04, 0.045, 0.06, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.35

    def add_area_light(name, loc, rot, energy, size, color=(1.0, 0.96, 0.88)):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot)

    add_area_light("Key_Softbox", (-2.6, -2.8, 2.2), (62, 0, -40), 160, 2.2, (1.0, 0.94, 0.82))
    add_area_light("Rim_Right", (2.8, -1.6, 1.4), (72, 0, 58), 110, 1.6, (0.88, 0.92, 1.0))
    add_area_light("Bottom_Fill", (0.0, -2.5, -2.2), (125, 0, 0), 35, 2.4, (0.95, 0.82, 0.6))

    # Front telephoto camera pulled back slightly so the full O-ring has generous top headroom
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 85
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (0, -5.8, 0.16)
    cam.rotation_euler = (math.radians(90), 0, 0)
    scene.camera = cam

    scene.render.filepath = OUT_CLASP
    bpy.ops.render.render(write_still=True)
    print(f"Rendered Cycles brass clasp -> {OUT_CLASP}")


if __name__ == "__main__":
    render_brass_clasp()

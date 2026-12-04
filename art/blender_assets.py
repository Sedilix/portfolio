"""
Headless Blender 5.3 asset generator for Benjamin Lim's portfolio:
  1. public/models/branch.glb — Sculpted organic 3D bougainvillea branch with subdivided curved
     5-petal crimson blossoms, buds, and gold stamens (PBR materials, ready for Three.js).
  2. public/art/clasp.png — Cycles OptiX raytraced machined brushed-brass swivel carabiner clasp
     with transparent background (converted to WebP by sharp).
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector, Euler, Matrix

OUT_GLB = r"d:\Builds\Portfolio\public\models\branch.glb"
OUT_CLASP = r"C:\Users\benli\.gemini\antigravity\brain\ce4020f4-fab4-4c98-bafb-1a31ca2a4e05\scratch\clasp_cycles.png"
OUT_BRANCH_PREVIEW = r"C:\Users\benli\.gemini\antigravity\brain\ce4020f4-fab4-4c98-bafb-1a31ca2a4e05\scratch\branch_cycles.png"

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(os.path.dirname(OUT_CLASP), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles_optix(scene, samples=64, res_x=512, res_y=640):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == 'OPTIX')
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Punchy'


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def bezier_pt(p0, p1, p2, p3, t):
    u = 1.0 - t
    return (u**3) * p0 + 3 * (u**2) * t * p1 + 3 * u * (t**2) * p2 + (t**3) * p3


def create_branch_curve(name, pts, radii, mat, resolution=16):
    curve_data = bpy.data.curves.new(name=name, type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.resolution_u = resolution
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = 5
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new('NURBS')
    spline.points.add(len(pts) - 1)
    for i, (pt, r) in enumerate(zip(pts, radii)):
        spline.points[i].co = (pt.x, pt.y, pt.z, 1.0)
        spline.points[i].radius = r
    spline.use_endpoint_u = True

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def create_sculpted_blossom(name, location, normal_dir, scale_val, rot_z, mat_petal, mat_stamen):
    """Creates a lush sculpted 3D 5-petal cupped bougainvillea/plum blossom with subdivision."""
    bm = bmesh.new()

    # Build 5 organic cupped petals
    for k in range(5):
        ang = rot_z + (k / 5.0) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        # Cupped rounded petal grid (3 rings x 5 angular segments)
        p_verts = []
        for r_i, (r_dist, width, z_cup) in enumerate([
            (0.08, 0.14, 0.02),
            (0.45, 0.42, 0.18),
            (0.84, 0.40, 0.24),
            (1.06, 0.18, 0.16),
        ]):
            row = []
            for s_i, s_frac in enumerate([-1.0, -0.5, 0.0, 0.5, 1.0]):
                lx = r_dist
                ly = s_frac * width
                # Subtle organic curl along edges
                lz = z_cup - (s_frac * s_frac) * 0.07 + math.sin(k * 2.1 + r_i) * 0.02
                wx = lx * ca - ly * sa
                wy = lx * sa + ly * ca
                row.append(bm.verts.new((wx, wy, lz)))
            p_verts.append(row)

        for r_i in range(len(p_verts) - 1):
            for s_i in range(len(p_verts[0]) - 1):
                bm.faces.new((
                    p_verts[r_i][s_i],
                    p_verts[r_i + 1][s_i],
                    p_verts[r_i + 1][s_i + 1],
                    p_verts[r_i][s_i + 1],
                ))

    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_petal)

    # Smooth subdivision + subtle thickness
    sub = obj.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 2
    sol = obj.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.025

    # Align flower Z axis along normal_dir
    rot_quat = Vector((0, 0, 1)).rotation_difference(normal_dir.normalized())
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = rot_quat
    obj.location = location
    obj.scale = (scale_val, scale_val, scale_val)

    # Golden stamen cluster at center
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.18 * scale_val, location=location + normal_dir.normalized() * (0.08 * scale_val))
    stamen = bpy.context.active_object
    stamen.name = name + "_Stamen"
    stamen.data.materials.append(mat_stamen)
    for p in obj.data.polygons:
        p.use_smooth = True
    for p in stamen.data.polygons:
        p.use_smooth = True
    return [obj, stamen]


def build_and_export_branch():
    clear_scene()

    mat_bark = make_pbr_mat("Bark_BronzeInk", (0.11, 0.085, 0.07), roughness=0.72, metallic=0.12)
    mat_petal = make_pbr_mat("Blossom_Crimson", (0.68, 0.11, 0.14), roughness=0.38, metallic=0.04, coat=0.25)
    mat_petal_hi = make_pbr_mat("Blossom_Vermilion", (0.82, 0.19, 0.18), roughness=0.34, metallic=0.05, coat=0.3)
    mat_stamen = make_pbr_mat("Stamen_Gold", (0.92, 0.74, 0.36), roughness=0.28, metallic=0.75, emission=(0.95, 0.72, 0.30), emission_strength=0.45)

    # Organic knotted main bough extending from right (x=+1.8) across to left (x=-1.4)
    main_pts = [
        Vector((1.85, 0.45, -0.35)),
        Vector((1.15, 0.38, -0.10)),
        Vector((0.45, 0.12, 0.12)),
        Vector((-0.25, -0.14, 0.24)),
        Vector((-0.95, -0.34, 0.16)),
        Vector((-1.50, -0.46, 0.04)),
    ]
    main_r = [0.095, 0.075, 0.058, 0.042, 0.026, 0.012]
    objs = [create_branch_curve("Branch_Main", main_pts, main_r, mat_bark)]

    # Secondary gnarled twigs branching in full 3D depth
    twigs = [
        (
            [Vector((0.68, 0.22, 0.04)), Vector((0.35, 0.52, 0.28)), Vector((-0.05, 0.72, 0.42)), Vector((-0.48, 0.68, 0.35))],
            [0.044, 0.032, 0.021, 0.009],
        ),
        (
            [Vector((0.92, 0.30, -0.04)), Vector((0.78, -0.15, 0.26)), Vector((0.52, -0.62, 0.38)), Vector((0.18, -0.96, 0.28))],
            [0.046, 0.034, 0.022, 0.010],
        ),
        (
            [Vector((-0.18, -0.12, 0.22)), Vector((-0.55, 0.08, 0.44)), Vector((-0.96, 0.16, 0.48)), Vector((-1.32, 0.08, 0.38))],
            [0.034, 0.024, 0.016, 0.008],
        ),
        (
            [Vector((1.22, 0.40, -0.12)), Vector((1.04, 0.78, 0.08)), Vector((0.76, 1.04, 0.22)), Vector((0.44, 1.08, 0.18))],
            [0.038, 0.026, 0.016, 0.008],
        ),
        (
            [Vector((-0.68, -0.26, 0.20)), Vector((-0.88, -0.58, 0.36)), Vector((-1.15, -0.82, 0.32))],
            [0.025, 0.016, 0.008],
        ),
    ]
    for idx, (pts, rads) in enumerate(twigs):
        objs.append(create_branch_curve(f"Branch_Twig_{idx}", pts, rads, mat_bark))

    # Convert curves to smooth meshes for clean GLB export
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')

    # Add sculpted 3D crimson blossom clusters along the bough & twig tips
    blossom_nodes = [
        (Vector((-1.46, -0.45, 0.08)), Vector((-0.2, 0.1, 0.95)), 0.17, 0.2),
        (Vector((-1.28, -0.36, 0.18)), Vector((0.25, -0.15, 0.92)), 0.14, 1.4),
        (Vector((-1.30, 0.09, 0.42)), Vector((-0.15, 0.2, 0.95)), 0.17, 0.7),
        (Vector((-1.02, 0.18, 0.50)), Vector((0.2, 0.1, 0.95)), 0.14, 2.1),
        (Vector((-0.46, 0.69, 0.38)), Vector((-0.1, 0.25, 0.94)), 0.18, 0.4),
        (Vector((-0.18, 0.74, 0.46)), Vector((0.25, 0.15, 0.92)), 0.15, 1.8),
        (Vector((0.12, 0.58, 0.34)), Vector((-0.2, -0.1, 0.95)), 0.13, 2.7),
        (Vector((0.46, 1.08, 0.22)), Vector((0.1, 0.2, 0.95)), 0.16, 1.1),
        (Vector((0.76, 1.00, 0.26)), Vector((-0.2, 0.15, 0.94)), 0.13, 2.4),
        (Vector((0.20, -0.94, 0.32)), Vector((0.1, -0.2, 0.95)), 0.17, 0.5),
        (Vector((0.48, -0.64, 0.42)), Vector((-0.22, -0.12, 0.93)), 0.15, 1.9),
        (Vector((0.72, -0.22, 0.30)), Vector((0.25, -0.1, 0.92)), 0.13, 2.9),
        (Vector((-1.14, -0.80, 0.35)), Vector((-0.18, -0.2, 0.93)), 0.15, 1.2),
        (Vector((-0.88, -0.58, 0.40)), Vector((0.15, -0.15, 0.95)), 0.12, 2.3),
        (Vector((0.36, 0.14, 0.20)), Vector((0.12, 0.18, 0.95)), 0.16, 0.9),
        (Vector((-0.34, -0.16, 0.30)), Vector((-0.15, 0.12, 0.96)), 0.15, 2.0),
    ]

    for i, (loc, nrm, sc, rz) in enumerate(blossom_nodes):
        mat = mat_petal if i % 2 == 0 else mat_petal_hi
        create_sculpted_blossom(f"Blossom_{i}", loc, nrm, sc, rz, mat, mat_stamen)

    # Export clean GLB with modifiers applied
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_apply=True,
        export_materials='EXPORT',
        export_normals=True,
    )
    print(f"Exported 3D branch GLB -> {OUT_GLB}")


def render_brass_clasp():
    """Models & Cycles-OptiX raytraces a photorealistic machined brushed-brass swivel carabiner clasp."""
    clear_scene()
    scene = bpy.context.scene
    setup_cycles_optix(scene, samples=72, res_x=420, res_y=540)

    # Brushed antique-brass PBR material with anisotropic micro-grain
    mat_brass = bpy.data.materials.new("Machined_Brass")
    mat_brass.use_nodes = True
    nt = mat_brass.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.78, 0.61, 0.34, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.96
    bsdf.inputs["Roughness"].default_value = 0.24
    if "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = 0.65

    mat_dark_brass = make_pbr_mat("Dark_Gunmetal_Brass", (0.16, 0.13, 0.10), roughness=0.32, metallic=0.92)

    # 1. Top rounded D-ring bail (receives lanyard cord)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.38, minor_radius=0.075,
        major_segments=48, minor_segments=20,
        location=(0, 0, 0.85), rotation=(math.radians(90), 0, 0)
    )
    bail = bpy.context.active_object
    bail.scale = (1.15, 1.0, 0.72)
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
    # Taper bottom slightly in edit mode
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

    # Front orthographic/telephoto camera
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 85
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (0, -4.6, 0.14)
    cam.rotation_euler = (math.radians(90), 0, 0)
    scene.camera = cam

    scene.render.filepath = OUT_CLASP
    bpy.ops.render.render(write_still=True)
    print(f"Rendered Cycles brass clasp -> {OUT_CLASP}")


if __name__ == "__main__":
    build_and_export_branch()
    render_brass_clasp()

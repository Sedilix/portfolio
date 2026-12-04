"""
Headless Blender 5.3 asset generator for Benjamin Lim's portfolio:
  - public/models/branch.glb — Fine-art gnarled 3D bougainvillea branch with slender
    calligraphic twigs and lush clusters of small ruffled crimson-ruby 3D florets.
"""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector

OUT_GLB = r"d:\Builds\Portfolio\public\models\branch.glb"
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, base_color, roughness=0.55, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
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


def create_gnarled_twig(name, pts, radii, mat, resolution=14):
    curve_data = bpy.data.curves.new(name=name, type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.resolution_u = resolution
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = 4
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


def create_ruffled_floret(name, location, normal_dir, scale_val, rot_z, mat_petal, mat_stamen):
    """Creates a delicate, ruffled 3D bougainvillea/plum floret (compact, organic, fine-art scale)."""
    bm = bmesh.new()

    for k in range(5):
        ang = rot_z + (k / 5.0) * math.tau + math.sin(k * 3.7) * 0.12
        ca, sa = math.cos(ang), math.sin(ang)
        p_verts = []
        # Compact overlapping ruffled petals
        for r_i, (r_dist, width, z_cup) in enumerate([
            (0.06, 0.16, 0.02),
            (0.38, 0.44, 0.20),
            (0.76, 0.46, 0.28),
            (0.98, 0.22, 0.18),
        ]):
            row = []
            for s_i, s_frac in enumerate([-1.0, -0.45, 0.0, 0.45, 1.0]):
                lx = r_dist
                ly = s_frac * width
                # Delicate ruffle wave along petal margin
                ruffle = math.sin(s_frac * 3.2 + k * 1.9 + r_i * 1.1) * 0.06 * (r_i / 3.0)
                lz = z_cup - (s_frac * s_frac) * 0.08 + ruffle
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

    sub = obj.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    sol = obj.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.028

    rot_quat = Vector((0, 0, 1)).rotation_difference(normal_dir.normalized())
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = rot_quat
    obj.location = location
    obj.scale = (scale_val, scale_val, scale_val)

    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=1,
        radius=0.14 * scale_val,
        location=location + normal_dir.normalized() * (0.09 * scale_val),
    )
    stamen = bpy.context.active_object
    stamen.name = name + "_Stamen"
    stamen.data.materials.append(mat_stamen)
    for p in obj.data.polygons:
        p.use_smooth = True
    for p in stamen.data.polygons:
        p.use_smooth = True


def add_blossom_cluster(prefix, center, base_dir, cluster_scale, seed, mats_petal, mat_stamen):
    """Builds a natural tight cluster of 3-4 varied ruffled florets + buds (like real bougainvillea)."""
    offsets = [
        (Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0)), 1.0),
        (Vector((-0.075, 0.055, 0.025)), Vector((-0.35, 0.25, 0.9)), 0.78),
        (Vector((0.068, -0.052, 0.02)), Vector((0.32, -0.22, 0.9)), 0.72),
        (Vector((-0.02, -0.075, -0.015)), Vector((-0.1, -0.4, 0.9)), 0.58),
    ]
    for j, (off, d_off, mult) in enumerate(offsets):
        loc = center + off * (cluster_scale / 0.085)
        nrm = (base_dir + d_off * 0.45).normalized()
        mat = mats_petal[(seed + j) % len(mats_petal)]
        create_ruffled_floret(
            f"{prefix}_{j}",
            loc,
            nrm,
            cluster_scale * mult,
            seed * 1.3 + j * 1.7,
            mat,
            mat_stamen,
        )


def build_fine_art_branch():
    clear_scene()

    # Fine-art gongbi palette: deep charcoal-ink bark + rich deep ruby/crimson velvet petals
    mat_bark = make_pbr_mat("Bark_InkCharcoal", (0.075, 0.062, 0.055), roughness=0.82, metallic=0.08)
    mat_ruby = make_pbr_mat("Petal_DeepRuby", (0.42, 0.055, 0.085), roughness=0.58, metallic=0.02, coat=0.12)
    mat_crimson = make_pbr_mat("Petal_Crimson", (0.62, 0.10, 0.13), roughness=0.52, metallic=0.02, coat=0.15)
    mat_vermilion = make_pbr_mat("Petal_SoftRose", (0.76, 0.18, 0.19), roughness=0.48, metallic=0.02, coat=0.18)
    mat_stamen = make_pbr_mat("Stamen_AntiqueGold", (0.88, 0.70, 0.34), roughness=0.35, metallic=0.55, emission=(0.92, 0.72, 0.32), emission_strength=0.35)
    petal_mats = [mat_ruby, mat_crimson, mat_vermilion]

    # Coordinate convention: root is at (0, 0, 0) on the right obsidian edge;
    # branch grows toward -X (left into the Supertree & sky), -Y (downward), +Z (slightly toward camera).
    # Note: glTF exports Blender (X, Y, Z) -> Three.js (X, Z, -Y), so we build directly in Y-up friendly space
    # by laying the branch in Blender's (X, Z) plane with depth along -Y!
    # Wait: even simpler — build in standard (X=horizontal, Y=vertical, Z=toward camera) and rotate -90 deg X on export,
    # OR build natively in glTF Y-up: X = right(+), Z = up(+), Y = into screen(-) -> glTF (X, Y=up, Z=toward camera)!
    # Let's build natively in Blender Z-up where:
    #   X = horizontal (-left, +right), root at X = 0
    #   Z = vertical (+up, -down), root at Z = 0
    #   Y = depth (-toward camera, +into background)
    # In glTF export, Blender (X, Y, Z) maps directly to Three.js (X, Z, -Y), meaning:
    #   Three.js X = Blender X (horizontal)
    #   Three.js Y = Blender Z (vertical!)
    #   Three.js Z = -Blender Y (toward camera!)
    # Zero rotation hacks needed in Three.js!!

    def P(x, y_up, z_cam):
        # Convert intuitive (x_right, y_up, z_toward_cam) -> Blender (X, -Z_cam, Y_up)
        return Vector((x, -z_cam, y_up))

    # Slender, gnarled calligraphic main bough sweeping diagonally down-left across the torn seam
    main_pts = [
        P(0.10,  0.14, -0.05),
        P(-0.22, 0.04,  0.04),
        P(-0.56, -0.14, 0.10),
        P(-0.92, -0.26, 0.15),
        P(-1.26, -0.34, 0.12),
        P(-1.58, -0.44, 0.08),
    ]
    main_r = [0.028, 0.022, 0.017, 0.013, 0.009, 0.0045]
    curves = [create_gnarled_twig("Bough_Main", main_pts, main_r, mat_bark)]

    # Delicate gnarled sub-twigs matching the exact gongbi silhouette
    twigs = [
        # Upper-left shoot reaching delicately into the cream sky beside the Supertree
        ([P(-0.62, -0.16, 0.11), P(-0.88, -0.04, 0.16), P(-1.16, 0.04, 0.19), P(-1.42, 0.02, 0.15)], [0.012, 0.009, 0.006, 0.0035]),
        # Fine upward fork off upper-left shoot
        ([P(-1.02, 0.00, 0.18), P(-1.14, 0.12, 0.20), P(-1.26, 0.18, 0.18)], [0.006, 0.004, 0.0025]),
        # Lower-left hanging shoot curving down toward the skyscrapers
        ([P(-0.88, -0.25, 0.15), P(-1.08, -0.42, 0.18), P(-1.28, -0.58, 0.16), P(-1.44, -0.68, 0.12)], [0.010, 0.0075, 0.005, 0.003]),
        # Lower-right delicate trailing shoot over the dark obsidian void
        ([P(-0.28, 0.01, 0.06), P(-0.38, -0.22, 0.11), P(-0.50, -0.46, 0.14), P(-0.64, -0.68, 0.11)], [0.011, 0.008, 0.0055, 0.003]),
        # Short upper-right gnarl near the torn edge
        ([P(-0.18, 0.05, 0.03), P(-0.30, 0.22, 0.08), P(-0.46, 0.34, 0.10)], [0.010, 0.007, 0.0035]),
    ]
    for i, (pts, rads) in enumerate(twigs):
        curves.append(create_gnarled_twig(f"Twig_{i}", pts, rads, mat_bark))

    bpy.ops.object.select_all(action='DESELECT')
    for c in curves:
        c.select_set(True)
    bpy.context.view_layer.objects.active = curves[0]
    bpy.ops.object.convert(target='MESH')

    # Add tight, lush clusters of small ruffled 3D crimson florets along the twigs
    # Facing direction toward camera = P(0, 0, 1) -> Blender (0, -1, 0)
    clusters = [
        (P(-1.38,  0.02, 0.17), P(-0.15,  0.10, 1.0), 0.078, 1),
        (P(-1.22,  0.16, 0.20), P(-0.10,  0.22, 1.0), 0.064, 2),
        (P(-1.06, -0.02, 0.18), P( 0.12,  0.15, 1.0), 0.072, 3),
        (P(-1.54, -0.43, 0.10), P(-0.20, -0.10, 1.0), 0.076, 4),
        (P(-1.28, -0.34, 0.14), P( 0.10, -0.15, 1.0), 0.068, 5),
        (P(-1.42, -0.66, 0.14), P(-0.15, -0.22, 1.0), 0.072, 6),
        (P(-1.12, -0.46, 0.19), P( 0.18, -0.12, 1.0), 0.066, 7),
        (P(-0.74, -0.20, 0.14), P(-0.08,  0.12, 1.0), 0.074, 8),
        (P(-0.46, -0.10, 0.12), P( 0.15,  0.08, 1.0), 0.070, 9),
        (P(-0.46,  0.33, 0.12), P(-0.10,  0.25, 1.0), 0.068, 10),
        (P(-0.28,  0.20, 0.10), P( 0.15,  0.18, 1.0), 0.060, 11),
        (P(-0.48, -0.44, 0.16), P( 0.12, -0.18, 1.0), 0.068, 12),
        (P(-0.63, -0.66, 0.13), P(-0.12, -0.20, 1.0), 0.062, 13),
    ]
    for idx, (loc, nrm, sc, seed) in enumerate(clusters):
        add_blossom_cluster(f"Cluster_{idx}", loc, nrm, sc, seed, petal_mats, mat_stamen)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_apply=True,
        export_materials='EXPORT',
        export_normals=True,
    )
    print(f"Exported fine-art 3D branch GLB -> {OUT_GLB}")


if __name__ == "__main__":
    build_fine_art_branch()

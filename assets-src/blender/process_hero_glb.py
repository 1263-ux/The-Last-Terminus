#!/usr/bin/env python3
"""
Automated Hero GLB Post-Production & Review Pipeline (Blender 4.0 Headless).

Takes raw AI-generated 3D hero meshes (Tripo3D / Hyper3D Rodin / Hunyuan3D / Meshy),
normalizes scale, pivot, orientation, triangle budget, texture resolution, and
renders a 4-angle studio review contact sheet before Three.js integration.

Usage:
  blender --background --python assets-src/blender/process_hero_glb.py -- \
    --input assets-src/incoming/raw_locomotive.glb \
    --output public/assets/hero/sky-locomotive-v01.glb \
    --review assets-src/blender/renders/sky-locomotive-review.png \
    --target-length 9.2 \
    --max-tris 38000 \
    --rotate-z-deg 0 \
    --max-tex 2048
"""

import argparse
import math
import os
import sys
import tempfile

import bpy
from mathutils import Euler, Vector
from PIL import Image, ImageDraw


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Process Hero GLB for WebGL")
    parser.add_argument("--input", required=True, help="Raw input .glb/.gltf/.obj/.fbx")
    parser.add_argument("--output", required=True, help="Processed output .glb")
    parser.add_argument("--review", default="", help="Optional 2x2 Cycles review PNG path")
    parser.add_argument("--target-length", type=float, default=0.0, help="Normalize longest XY dimension (meters)")
    parser.add_argument("--target-height", type=float, default=0.0, help="Normalize Z height (meters)")
    parser.add_argument("--rotate-z-deg", type=float, default=0.0, help="Yaw rotation around Blender Z axis (degrees)")
    parser.add_argument("--max-tris", type=int, default=40000, help="Max total triangle budget (0 to disable)")
    parser.add_argument("--max-tex", type=int, default=2048, help="Max texture dimension in px")
    parser.add_argument("--samples", type=int, default=24, help="Cycles samples per review angle")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_asset(filepath: str):
    ext = os.path.splitext(filepath)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=filepath)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=filepath)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=filepath)
    else:
        raise ValueError(f"Unsupported input format: {ext}")


def get_mesh_objects():
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]


def count_tris(meshes) -> int:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in meshes:
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()
    return total


def compute_world_bounds(meshes):
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    for obj in meshes:
        for corner in obj.bound_box:
            world_pt = obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, world_pt.x)
            min_v.y = min(min_v.y, world_pt.y)
            min_v.z = min(min_v.z, world_pt.z)
            max_v.x = max(max_v.x, world_pt.x)
            max_v.y = max(max_v.y, world_pt.y)
            max_v.z = max(max_v.z, world_pt.z)
    return min_v, max_v


def normalize_transform(meshes, rotate_z_deg: float, target_length: float, target_height: float):
    # Create temporary root empty so hierarchies transform cleanly together
    root = bpy.data.objects.new("HeroRoot", None)
    bpy.context.scene.collection.objects.link(root)

    top_level = [obj for obj in bpy.context.scene.objects if obj != root and obj.parent is None]
    for obj in top_level:
        obj.parent = root
        obj.matrix_parent_inverse = root.matrix_world.inverted()

    bpy.context.view_layer.update()

    if abs(rotate_z_deg) > 1e-4:
        root.rotation_euler = Euler((0.0, 0.0, math.radians(rotate_z_deg)), "XYZ")
        bpy.context.view_layer.update()

    min_v, max_v = compute_world_bounds(meshes)
    size = max_v - min_v

    scale_factor = 1.0
    if target_length > 0.0:
        cur_xy = max(size.x, size.y, 1e-5)
        scale_factor = target_length / cur_xy
    elif target_height > 0.0:
        cur_z = max(size.z, 1e-5)
        scale_factor = target_height / cur_z

    if abs(scale_factor - 1.0) > 1e-5:
        root.scale = (scale_factor, scale_factor, scale_factor)
        bpy.context.view_layer.update()

    # Recompute bounds after rotation + scaling and place bottom-center at (0, 0, 0)
    min_v, max_v = compute_world_bounds(meshes)
    center_x = 0.5 * (min_v.x + max_v.x)
    center_y = 0.5 * (min_v.y + max_v.y)
    root.location = (-center_x, -center_y, -min_v.z)
    bpy.context.view_layer.update()

    # Unparent while keeping world transforms, then remove helper empty
    for obj in top_level:
        world_mat = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = world_mat
    bpy.data.objects.remove(root, do_unlink=True)

    # Apply transforms cleanly on mesh objects
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    if meshes:
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bpy.context.view_layer.update()
    return compute_world_bounds(meshes)


def decimate_if_needed(meshes, max_tris: int):
    if max_tris <= 0:
        return
    current = count_tris(meshes)
    if current <= max_tris:
        print(f"[process_hero_glb] Triangles {current} <= budget {max_tris}; skipping decimate.")
        return

    ratio = max(0.08, min(0.95, max_tris / float(current)))
    print(f"[process_hero_glb] Decimating from {current} tris -> target {max_tris} (ratio={ratio:.3f})")
    for obj in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new(name="WebGLDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = False
        bpy.ops.object.modifier_apply(modifier=mod.name)


def optimize_textures_and_materials(max_tex: int):
    # Downscale oversized textures while preserving packed data
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        w, h = img.size[0], img.size[1]
        if max(w, h) > max_tex:
            scale = max_tex / float(max(w, h))
            new_w = max(64, int(round(w * scale)))
            new_h = max(64, int(round(h * scale)))
            print(f"[process_hero_glb] Resizing texture '{img.name}': {w}x{h} -> {new_w}x{new_h}")
            img.scale(new_w, new_h)
            img.pack()

    # Guard against glossy-plastic artifacts when AI models omit roughness maps
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                rough_input = node.inputs.get("Roughness")
                if rough_input and not rough_input.is_linked and rough_input.default_value < 0.25:
                    rough_input.default_value = 0.35


def export_glb(output_path: str):
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_yup=True,
        export_apply=True,
    )
    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"[process_hero_glb] Exported {output_path} ({size_mb:.2f} MB)")


def setup_studio_and_render_review(meshes, review_path: str, samples: int):
    min_v, max_v = compute_world_bounds(meshes)
    center = 0.5 * (min_v + max_v)
    size = max_v - min_v
    radius = max(size.length * 0.5, 0.5)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 768
    scene.render.resolution_y = 576
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    # Neutral warm studio world
    world = bpy.data.worlds.new("ReviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.86, 0.87, 0.90, 1.0)
        bg.inputs[1].default_value = 1.15

    # Ground matte plane
    bpy.ops.mesh.primitive_plane_add(size=radius * 12.0, location=(center.x, center.y, min_v.z - 0.002))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if gbsdf:
        gbsdf.inputs["Base Color"].default_value = (0.78, 0.79, 0.81, 1.0)
        gbsdf.inputs["Roughness"].default_value = 0.88
    ground.data.materials.append(gmat)

    # Three-point studio rig
    def add_area(name, loc, target, energy, color, area_size):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = area_size
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        direction = (target - Vector(loc)).normalized()
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    d = radius * 3.0
    add_area("Key", (center.x + d, center.y - d, center.z + d * 0.9), center, 900.0 * radius, (1.0, 0.96, 0.90), radius * 1.5)
    add_area("Fill", (center.x - d, center.y - d * 0.5, center.z + d * 0.4), center, 350.0 * radius, (0.88, 0.93, 1.0), radius * 2.0)
    add_area("Rim", (center.x - d * 0.4, center.y + d, center.z + d * 0.8), center, 450.0 * radius, (1.0, 0.95, 0.86), radius * 1.2)

    cam_data = bpy.data.cameras.new("ReviewCam")
    cam_data.lens = 50
    cam_obj = bpy.data.objects.new("ReviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = radius * 2.75
    views = [
        ("Front 3/4", (center.x + dist * 0.72, center.y - dist * 0.72, center.z + dist * 0.34)),
        ("Side Profile", (center.x + dist * 1.02, center.y, center.z + dist * 0.12)),
        ("Rear 3/4", (center.x - dist * 0.72, center.y + dist * 0.72, center.z + dist * 0.34)),
        ("Top 3/4", (center.x + dist * 0.55, center.y - dist * 0.55, center.z + dist * 0.95)),
    ]

    tiles = []
    with tempfile.TemporaryDirectory() as tmpdir:
        for idx, (label, cam_pos) in enumerate(views):
            cam_obj.location = cam_pos
            direction = (center - Vector(cam_pos)).normalized()
            cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
            out_tile = os.path.join(tmpdir, f"tile_{idx}.png")
            scene.render.filepath = out_tile
            bpy.ops.render.render(write_still=True)
            im = Image.open(out_tile).convert("RGB")
            draw = ImageDraw.Draw(im)
            draw.rectangle([(12, 12), (180, 44)], fill=(20, 26, 32))
            draw.text((22, 20), label, fill=(245, 240, 228))
            tiles.append(im)

    sheet = Image.new("RGB", (768 * 2, 576 * 2), (24, 28, 34))
    sheet.paste(tiles[0], (0, 0))
    sheet.paste(tiles[1], (768, 0))
    sheet.paste(tiles[2], (0, 576))
    sheet.paste(tiles[3], (768, 576))
    os.makedirs(os.path.dirname(os.path.abspath(review_path)), exist_ok=True)
    sheet.save(review_path)
    print(f"[process_hero_glb] Saved 4-view studio review sheet: {review_path}")


def main():
    args = parse_args()
    clear_scene()
    import_asset(args.input)
    meshes = get_mesh_objects()
    if not meshes:
        raise RuntimeError(f"No mesh objects found in {args.input}")

    raw_tris = count_tris(meshes)
    print(f"[process_hero_glb] Imported {len(meshes)} mesh(es), {raw_tris} tris.")

    min_v, max_v = normalize_transform(meshes, args.rotate_z_deg, args.target_length, args.target_height)
    size = max_v - min_v
    print(f"[process_hero_glb] Normalized bounds: W={size.x:.3f}m D={size.y:.3f}m H={size.z:.3f}m")

    decimate_if_needed(meshes, args.max_tris)
    optimize_textures_and_materials(args.max_tex)
    final_tris = count_tris(meshes)
    print(f"[process_hero_glb] Final triangle count: {final_tris}")

    export_glb(args.output)

    if args.review:
        setup_studio_and_render_review(meshes, args.review, args.samples)


if __name__ == "__main__":
    main()

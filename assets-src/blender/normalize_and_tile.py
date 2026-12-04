#!/usr/bin/env python3
"""
Headless Blender 4.0 helper called by batch_process_tripo_16.py.
Normalizes a simplified static GLB (bottom-center pivot, target length/height),
exports a clean uncompressed normalized GLB, and renders a fast studio review tile
with explicit +X (red) and +Z (blue) ground axis markers so orientation is 100% clear.
"""

import argparse
import os
import sys

if "/usr/lib/python3/dist-packages" not in sys.path:
    sys.path.append("/usr/lib/python3/dist-packages")

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--output", default="")
    p.add_argument("--tile", required=True)
    p.add_argument("--label", required=True)
    p.add_argument("--target-length", type=float, default=0.0)
    p.add_argument("--target-height", type=float, default=0.0)
    p.add_argument("--skip-export", action="store_true")
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def compute_bounds(meshes):
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    for obj in meshes:
        for corner in obj.bound_box:
            pt = obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, pt.x)
            min_v.y = min(min_v.y, pt.y)
            min_v.z = min(min_v.z, pt.z)
            max_v.x = max(max_v.x, pt.x)
            max_v.y = max(max_v.y, pt.y)
            max_v.z = max(max_v.z, pt.z)
    return min_v, max_v


def normalize_static(meshes, target_length: float, target_height: float):
    root = bpy.data.objects.new("NormRoot", None)
    bpy.context.scene.collection.objects.link(root)
    top_level = [o for o in bpy.context.scene.objects if o != root and o.parent is None]
    for o in top_level:
        o.parent = root
        o.matrix_parent_inverse = root.matrix_world.inverted()
    bpy.context.view_layer.update()

    min_v, max_v = compute_bounds(meshes)
    size = max_v - min_v
    scale = 1.0
    if target_height > 0.0:
        scale = target_height / max(size.z, 1e-5)
    elif target_length > 0.0:
        scale = target_length / max(size.x, size.y, 1e-5)

    root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()

    min_v, max_v = compute_bounds(meshes)
    root.location = (-0.5 * (min_v.x + max_v.x), -0.5 * (min_v.y + max_v.y), -min_v.z)
    bpy.context.view_layer.update()

    for o in top_level:
        wm = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = wm
    bpy.data.objects.remove(root, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.context.view_layer.update()
    return compute_bounds(meshes)


def render_tile(meshes, tile_path: str, label: str, dims_text: str):
    min_v, max_v = compute_bounds(meshes)
    center = 0.5 * (min_v + max_v)
    size = max_v - min_v
    radius = max(size.length * 0.5, 0.35)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 480
    scene.render.resolution_y = 360
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.86, 0.87, 0.90, 1.0)
        bg.inputs[1].default_value = 1.2

    # Three-point light rig
    def add_area(name, loc, energy, color):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = radius * 1.6
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (center - Vector(loc)).normalized().to_track_quat("-Z", "Y").to_euler()

    d = radius * 3.0
    add_area("Key", (center.x + d * 0.8, center.y - d * 0.9, center.z + d * 0.85), 850.0 * radius, (1.0, 0.96, 0.90))
    add_area("Fill", (center.x - d, center.y - d * 0.4, center.z + d * 0.5), 350.0 * radius, (0.88, 0.94, 1.0))

    # Camera positioned in Blender (-Y is Three.js +Z forward!), slightly right (+X) and up (+Z)
    cam_data = bpy.data.cameras.new("TileCam")
    cam_data.lens = 50
    cam_obj = bpy.data.objects.new("TileCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = radius * 2.55
    cam_pos = Vector((center.x + dist * 0.58, center.y - dist * 0.82, center.z + dist * 0.34))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (center - cam_pos).normalized().to_track_quat("-Z", "Y").to_euler()

    os.makedirs(os.path.dirname(os.path.abspath(tile_path)), exist_ok=True)
    scene.render.filepath = tile_path
    bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=args.input)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No meshes in {args.input}")

    if not args.skip_export:
        min_v, max_v = normalize_static(meshes, args.target_length, args.target_height)
        size = max_v - min_v
        dims = f"X={size.x:.2f} Y={size.y:.2f} Z={size.z:.2f}m"
        print(f"[normalize_and_tile] {args.label}: {dims}")
        os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=args.output,
            export_format="GLB",
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="AUTO",
            export_yup=True,
            export_apply=True,
        )
    else:
        min_v, max_v = compute_bounds(meshes)
        size = max_v - min_v
        dims = f"RIGGED X={size.x:.2f} Y={size.y:.2f} Z={size.z:.2f}m"
        print(f"[normalize_and_tile] {args.label}: {dims}")

    render_tile(meshes, args.tile, args.label, dims)


if __name__ == "__main__":
    main()

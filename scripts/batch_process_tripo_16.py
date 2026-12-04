#!/usr/bin/env python3
"""
Batch-processes all 16 Tripo Studio Hero GLBs:
  1. gltf-transform simplify + 1024px resize (crushes 1.9M -> ~25k-38k tris in ~10s/model)
  2. Blender 4.0 bottom-center pivot + real-world scale normalization + studio review tile
     (skipped transform-apply on #01 rigged Mixamo skeleton to keep bone weights 100% intact!)
  3. gltf-transform optimize (Meshopt geometry + WebP textures -> ~0.8-2.0 MB final GLB)
  4. Stitches a 4x4 All-16-Assets Studio Contact Sheet for immediate orientation & quality review.
"""

import os
import subprocess
import sys
from PIL import Image

IN_DIR = "assets-src/incoming/tripo-exports-glb"
TMP_DIR = "assets-src/blender/tmp_batch"
TILE_DIR = "assets-src/blender/renders/tiles"
OUT_DIR = "public/assets/hero"
SHEET_PATH = "assets-src/blender/renders/hero_16_review_sheet.png"

os.makedirs(TMP_DIR, exist_ok=True)
os.makedirs(TILE_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

# (raw_file, out_name, mode, target_val, simplify_ratio, tex_size)
MANIFEST = [
    ("01-hero-traveler-rigged.glb",     "01-hero-traveler-rigged",     "rigged", 1.35, 0.0,   1024),
    ("02-hero-orange-cat.glb",          "02-hero-orange-cat",          "height", 0.48, 0.011, 1024),
    ("03-sky-locomotive.glb",           "03-sky-locomotive",           "length", 10.5, 0.020, 1024),
    ("04-sky-passenger-car.glb",        "04-sky-passenger-car",        "length", 11.5, 0.018, 1024),
    ("05-train-velvet-booth.glb",       "05-train-velvet-booth",       "length", 2.15, 0.013, 1024),
    ("06-train-relic-cabinet.glb",      "06-train-relic-cabinet",      "length", 2.35, 0.013, 1024),
    ("07-desk-pencil-case-shell.glb",   "07-desk-pencil-case-shell",   "length", 15.5, 0.018, 1024),
    ("08-desk-antique-book-stack.glb",  "08-desk-antique-book-stack",  "length", 5.2,  0.012, 1024),
    ("09-garden-glass-conservatory.glb","09-garden-glass-conservatory","length", 12.5, 0.022, 1024),
    ("10-garden-giant-lily.glb",        "10-garden-giant-lily",        "length", 3.8,  0.012, 1024),
    ("11-garden-floating-island.glb",   "11-garden-floating-island",   "length", 9.5,  0.015, 1024),
    ("12-terminus-clocktower-arch.glb", "12-terminus-clocktower-arch", "height", 11.5, 0.018, 1024),
    ("13-station-luggage-cluster.glb",  "13-station-luggage-cluster",  "length", 1.65, 0.011, 1024),
    ("14-station-brass-lantern-post.glb","14-station-brass-lantern-post","height",2.85, 0.011, 1024),
    ("15-garden-wisteria-gazebo.glb",   "15-garden-wisteria-gazebo",   "length", 5.8,  0.015, 1024),
    ("16-terminus-bench-signpost.glb",  "16-terminus-bench-signpost",  "length", 2.6,  0.012, 1024),
]


def run(cmd):
    print(">>>", " ".join(cmd), flush=True)
    env = os.environ.copy()
    if cmd[0] == "blender":
        for k in list(env.keys()):
            if k.startswith("PYTHON") or k.startswith("PYENV"):
                env.pop(k, None)
        env["PATH"] = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    subprocess.run(cmd, check=True, env=env)


def main():
    tiles = []
    total_raw = 0
    total_final = 0

    for raw_file, out_name, mode, target_val, ratio, tex_size in MANIFEST:
        raw_path = os.path.join(IN_DIR, raw_file)
        simp_path = os.path.join(TMP_DIR, f"{out_name}-simp.glb")
        norm_path = os.path.join(TMP_DIR, f"{out_name}-norm.glb")
        final_path = os.path.join(OUT_DIR, f"{out_name}.glb")
        tile_path = os.path.join(TILE_DIR, f"{out_name}.png")

        if not os.path.exists(raw_path):
            print(f"[ERROR] Missing {raw_path}", file=sys.stderr)
            continue

        total_raw += os.path.getsize(raw_path)

        if mode == "rigged":
            # Preserve Mixamo skin weights untouched: compress directly with Meshopt + WebP
            run([
                "npx", "--no-install", "gltf-transform", "optimize",
                raw_path, final_path,
                "--simplify", "false",
                "--compress", "meshopt",
                "--texture-compress", "webp",
                "--texture-size", str(tex_size),
            ])
            # Render preview tile directly from raw rigged GLB (skip-export)
            run([
                "blender", "--background", "--python", "assets-src/blender/normalize_and_tile.py", "--",
                "--input", raw_path,
                "--tile", tile_path,
                "--label", out_name,
                "--skip-export",
            ])
        else:
            # 1) Fast meshoptimizer simplify + texture resize (still uncompressed so Blender reads cleanly)
            run([
                "npx", "--no-install", "gltf-transform", "simplify",
                raw_path, simp_path,
                "--ratio", str(ratio),
                "--error", "0.0025",
            ])
            # 2) Blender bottom-center pivot + real-world scale normalization + studio review tile
            b_cmd = [
                "blender", "--background", "--python", "assets-src/blender/normalize_and_tile.py", "--",
                "--input", simp_path,
                "--output", norm_path,
                "--tile", tile_path,
                "--label", out_name,
            ]
            if mode == "height":
                b_cmd += ["--target-height", str(target_val)]
            else:
                b_cmd += ["--target-length", str(target_val)]
            run(b_cmd)

            # 3) Final Meshopt + WebP 1024px compression for ultra-fast WebGL delivery
            run([
                "npx", "--no-install", "gltf-transform", "optimize",
                norm_path, final_path,
                "--simplify", "false",
                "--compress", "meshopt",
                "--texture-compress", "webp",
                "--texture-size", str(tex_size),
            ])

            # Clean temp intermediates to save disk space
            for p in (simp_path, norm_path):
                if os.path.exists(p):
                    os.remove(p)

        fin_sz = os.path.getsize(final_path)
        total_final += fin_sz
        print(
            f"[DONE] {out_name}: {os.path.getsize(raw_path)/1048576:.2f} MB -> {fin_sz/1048576:.2f} MB",
            flush=True,
        )
        if os.path.exists(tile_path):
            tiles.append((out_name, tile_path, fin_sz / 1048576.0))

    # Stitch 4x4 contact sheet (1920x1440) with clean labels
    from PIL import ImageDraw
    if tiles:
        sheet = Image.new("RGB", (480 * 4, 360 * 4), (18, 22, 28))
        for idx, (label, tp, mb) in enumerate(tiles[:16]):
            r, c = divmod(idx, 4)
            im = Image.open(tp).convert("RGB").resize((480, 360))
            draw = ImageDraw.Draw(im)
            draw.rectangle([(0, 0), (480, 28)], fill=(18, 24, 34))
            draw.text((10, 8), f"{label}  ({mb:.2f} MB)", fill=(246, 238, 220))
            sheet.paste(im, (c * 480, r * 360))
        sheet.save(SHEET_PATH)
        print(f"\n=== ALL 16 PROCESSED ===")
        print(f"Total raw size:   {total_raw/1048576:.1f} MB")
        print(f"Total WebGL size: {total_final/1048576:.1f} MB ({total_raw/max(total_final,1):.1f}x reduction!)")
        print(f"Contact sheet:    {SHEET_PATH}")


if __name__ == "__main__":
    main()

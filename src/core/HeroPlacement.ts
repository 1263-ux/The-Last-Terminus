import * as THREE from 'three';
import { HERO_GLB_SLOTS, HeroSlotRegistry } from './AssetCatalog';
import { WorldContext } from './WorldInterface';

export interface HeroPlacementOptions {
  position: [number, number, number];
  rotationY?: number;
  rotationX?: number;
  rotationZ?: number;
  scale?: number | [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
  alignBottomToZero?: boolean;
  fallbackToHide?: THREE.Object3D | THREE.Object3D[];
}

/**
 * Resiliently loads and places a registered Hero GLB from HERO_GLB_SLOTS.
 * If the GLB succeeds, optionally hides any procedural fallback placeholder;
 * if offline/blocked, leaves the fallback untouched so the world never crashes.
 */
export async function tryPlaceHeroGLB(
  ctx: WorldContext,
  parent: THREE.Object3D,
  slot: keyof HeroSlotRegistry,
  opts: HeroPlacementOptions
): Promise<THREE.Group | null> {
  const url = HERO_GLB_SLOTS[slot];
  if (!url) return null;

  try {
    const info = await ctx.assetLoader.instantiateGLB(url, {
      castShadow: opts.castShadow ?? false,
      receiveShadow: opts.receiveShadow ?? true,
      alignBottomToZero: opts.alignBottomToZero ?? true,
    });

    info.root.position.set(opts.position[0], opts.position[1], opts.position[2]);
    if (opts.rotationX) info.root.rotation.x = opts.rotationX;
    if (opts.rotationY) info.root.rotation.y = opts.rotationY;
    if (opts.rotationZ) info.root.rotation.z = opts.rotationZ;

    if (typeof opts.scale === 'number') {
      info.root.scale.setScalar(opts.scale);
    } else if (Array.isArray(opts.scale)) {
      info.root.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    }

    parent.add(info.root);
    ctx.registerLoadedGlb(url.split('/').pop() ?? slot);

    if (opts.fallbackToHide) {
      const list = Array.isArray(opts.fallbackToHide)
        ? opts.fallbackToHide
        : [opts.fallbackToHide];
      for (const fb of list) {
        fb.traverse((node) => {
          if (node instanceof THREE.Mesh && !node.userData.noCollide) {
            node.userData.keepCollider = true;
          }
        });
        fb.visible = false;
      }
    }

    return info.root;
  } catch (err) {
    console.warn(`[HeroPlacement] Fallback kept for ${slot}:`, err);
    return null;
  }
}

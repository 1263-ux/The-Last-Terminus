import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface LoadedModelInfo {
  root: THREE.Group;
  size: THREE.Vector3;
  box: THREE.Box3;
  meshCount: number;
  materialNames: string[];
  animations: THREE.AnimationClip[];
}

export class AssetLoader {
  private loader = new GLTFLoader();
  private textureLoader = new THREE.TextureLoader();
  private cache = new Map<string, Promise<GLTF>>();
  private textureCache = new Map<string, Promise<THREE.Texture>>();
  private maxAnisotropy = 4;

  constructor() {
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  setMaxAnisotropy(value: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(16, value));
  }

  async loadGLTF(url: string): Promise<GLTF> {
    let pending = this.cache.get(url);
    if (!pending) {
      pending = new Promise<GLTF>((resolve, reject) => {
        this.loader.load(
          url,
          (gltf) => resolve(gltf),
          undefined,
          (err) => reject(err)
        );
      });
      this.cache.set(url, pending);
    }
    return pending;
  }

  async loadTexture(url: string, options?: { srgb?: boolean }): Promise<THREE.Texture> {
    let pending = this.textureCache.get(url);
    if (!pending) {
      pending = new Promise<THREE.Texture>((resolve, reject) => {
        this.textureLoader.load(
          url,
          (tex) => {
            tex.anisotropy = this.maxAnisotropy;
            if (options?.srgb !== false) {
              tex.colorSpace = THREE.SRGBColorSpace;
            }
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          (err) => reject(err)
        );
      });
      this.textureCache.set(url, pending);
    }
    return pending;
  }

  /**
   * Fire-and-forget silent background preloading for the next station's GLBs
   * during train transit so world transitions stay smooth and fast.
   */
  preloadUrls(urls: string[]): void {
    for (const url of urls) {
      if (!url) continue;
      if (url.endsWith('.glb') || url.endsWith('.gltf')) {
        void this.loadGLTF(url).catch(() => {
          // Ignore silent preload failures; live mount handles fallback gracefully
        });
      } else {
        void this.loadTexture(url).catch(() => {});
      }
    }
  }

  /**
   * Loads a GLB, returns a fresh cloned Group with shadows and crisp texture filtering enabled.
   * Optionally clones materials so per-instance emissive/color animation won't leak across instances.
   */
  async instantiateGLB(
    url: string,
    options?: {
      cloneMaterials?: boolean;
      castShadow?: boolean;
      receiveShadow?: boolean;
      alignBottomToZero?: boolean;
      targetScale?: number;
    }
  ): Promise<LoadedModelInfo> {
    const gltf = await this.loadGLTF(url);
    const cloned = gltf.scene.clone(true);
    const wrapper = new THREE.Group();
    wrapper.name = `GLBWrapper(${url.split('/').pop() ?? url})`;
    wrapper.add(cloned);

    const castShadow = options?.castShadow ?? true;
    const receiveShadow = options?.receiveShadow ?? true;
    const materialNameSet = new Set<string>();
    let meshCount = 0;

    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      meshCount += 1;
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;

      const applyMat = (mat: THREE.Material): THREE.Material => {
        const target = options?.cloneMaterials ? mat.clone() : mat;
        if (target.name) materialNameSet.add(target.name);
        if (target instanceof THREE.MeshStandardMaterial) {
          if (target.map) {
            target.map.anisotropy = this.maxAnisotropy;
            target.map.colorSpace = THREE.SRGBColorSpace;
            target.map.needsUpdate = true;
          }
          // Preserve subtle warmth without harsh plastic speculars
          if (target.roughness < 0.25 && target.metalness < 0.2) {
            target.roughness = 0.45;
          }
        }
        return target;
      };

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(applyMat);
      } else if (obj.material) {
        obj.material = applyMat(obj.material);
      }
    });

    if (options?.targetScale && options.targetScale !== 1) {
      cloned.scale.multiplyScalar(options.targetScale);
    }

    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    if (options?.alignBottomToZero && !box.isEmpty()) {
      cloned.position.y -= box.min.y;
      wrapper.updateMatrixWorld(true);
      box.setFromObject(cloned);
    }

    const size = new THREE.Vector3();
    box.getSize(size);

    return {
      root: wrapper,
      size,
      box,
      meshCount,
      materialNames: Array.from(materialNameSet),
      animations: gltf.animations ?? [],
    };
  }
}

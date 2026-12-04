import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PlayerAvatar } from './PlayerAvatar';
import { AudioManager } from '../core/AudioManager';

export interface ControllerInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
}

export class ThirdPersonController {
  readonly avatar = new PlayerAvatar();
  readonly position = new THREE.Vector3(0, 1, 0);
  readonly velocity = new THREE.Vector3();

  private bvh: MeshBVH | null = null;
  private colliderGeo: THREE.BufferGeometry | null = null;
  private grounded = false;
  private facingYaw = 0;
  private enabled = true;
  private fallLimitY = -14;
  private onFallCallback: (() => void) | null = null;
  private surfaceType: 'wood' | 'paper' | 'stone' = 'wood';

  // Capsule geometry specs (feet at position.y)
  private readonly radius = 0.34;
  private readonly capsuleSegmentHeight = 0.56; // total height ~1.24m
  private readonly gravity = -22;
  private readonly moveSpeed = 4.9;
  private readonly sprintMultiplier = 1.4;
  private readonly jumpSpeed = 7.6;

  // Reusable scratch objects (zero per-frame GC churn)
  private tempBox = new THREE.Box3();
  private tempSegment = new THREE.Line3();
  private tempVec = new THREE.Vector3();
  private tempVec2 = new THREE.Vector3();
  private tempTriPoint = new THREE.Vector3();
  private tempCapPoint = new THREE.Vector3();
  private wishDir = new THREE.Vector3();

  constructor(private audio: AudioManager) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }
  }

  setSurfaceType(surface: 'wood' | 'paper' | 'stone'): void {
    this.surfaceType = surface;
  }

  setFallHandler(limitY: number, callback: (() => void) | null): void {
    this.fallLimitY = limitY;
    this.onFallCallback = callback;
  }

  teleport(pos: THREE.Vector3, yaw?: number): void {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    if (yaw !== undefined) {
      this.facingYaw = yaw;
      this.avatar.group.rotation.y = yaw;
    }
    this.avatar.group.position.copy(this.position);
  }

  getFacingYaw(): number {
    return this.facingYaw;
  }

  isGrounded(): boolean {
    return this.grounded;
  }

  /**
   * Builds an exact triangle-level MeshBVH from any mix of procedural meshes and loaded GLB hierarchies.
   * Safe to rebuild dynamically whenever a bridge or gate activates.
   */
  rebuildColliders(roots: THREE.Object3D[]): void {
    if (this.colliderGeo) {
      this.colliderGeo.dispose();
      this.colliderGeo = null;
      this.bvh = null;
    }

    const geometries: THREE.BufferGeometry[] = [];
    for (const root of roots) {
      root.updateMatrixWorld(true);
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (!obj.visible && !obj.userData.keepCollider) return;
        if (obj.userData.noCollide) return;

        const src = obj.geometry;
        if (!src || !src.attributes.position) return;

        const nonIndexed = src.index ? src.toNonIndexed() : src.clone();
        // Strip everything except position so mergeGeometries never mismatches attributes
        const posOnly = new THREE.BufferGeometry();
        posOnly.setAttribute('position', nonIndexed.attributes.position.clone());
        posOnly.applyMatrix4(obj.matrixWorld);
        nonIndexed.dispose();
        geometries.push(posOnly);
      });
    }

    if (geometries.length === 0) return;

    const merged = mergeGeometries(geometries, false);
    for (const g of geometries) g.dispose();

    if (!merged) return;
    this.colliderGeo = merged;
    this.bvh = new MeshBVH(merged);
  }

  update(dt: number, input: ControllerInput, cameraYaw: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.enabled) {
      const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const moveZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);

      this.wishDir.set(0, 0, 0);
      if (moveX !== 0 || moveZ !== 0) {
        // Camera forward on XZ plane
        const forwardX = -Math.sin(cameraYaw);
        const forwardZ = -Math.cos(cameraYaw);
        const rightX = Math.cos(cameraYaw);
        const rightZ = -Math.sin(cameraYaw);

        this.wishDir
          .set(forwardX * moveZ + rightX * moveX, 0, forwardZ * moveZ + rightZ * moveX)
          .normalize();
      }

      const targetSpeed = this.moveSpeed * (input.sprint ? this.sprintMultiplier : 1.0);
      const accel = this.grounded ? 14 : 6;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this.wishDir.x * targetSpeed, Math.min(1, clampedDt * accel));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this.wishDir.z * targetSpeed, Math.min(1, clampedDt * accel));

      if (input.jump && this.grounded) {
        this.velocity.y = this.jumpSpeed;
        this.grounded = false;
      }

      if (this.wishDir.lengthSq() > 0.001) {
        const targetYaw = Math.atan2(this.wishDir.x, this.wishDir.z);
        let deltaYaw = targetYaw - this.facingYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
        this.facingYaw += deltaYaw * Math.min(1, clampedDt * 12);
      }
    } else {
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, clampedDt * 12));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, clampedDt * 12));
    }

    // Physics substeps for rock-solid BVH capsule resolution
    const steps = 4;
    const stepDt = clampedDt / steps;
    let touchedGround = false;

    for (let i = 0; i < steps; i++) {
      this.velocity.y += this.gravity * stepDt;
      if (this.velocity.y < -26) this.velocity.y = -26;

      this.position.addScaledVector(this.velocity, stepDt);

      if (this.bvh) {
        const stepGrounded = this.resolveCapsuleCollision();
        if (stepGrounded) touchedGround = true;
      }
    }

    this.grounded = touchedGround;

    // Update avatar visuals & subtle footsteps
    this.avatar.group.position.copy(this.position);
    this.avatar.group.rotation.y = this.facingYaw;
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.avatar.update(clampedDt, horizSpeed, this.grounded, elapsed);

    if (this.grounded && horizSpeed > 1.2) {
      this.audio.playStep(this.surfaceType);
    }

    if (this.position.y < this.fallLimitY && this.onFallCallback) {
      this.onFallCallback();
    }
  }

  private resolveCapsuleCollision(): boolean {
    if (!this.bvh) return false;
    const r = this.radius;

    // Capsule interior line segment in world space (feet at position.y)
    this.tempSegment.start.set(this.position.x, this.position.y + r, this.position.z);
    this.tempSegment.end.set(
      this.position.x,
      this.position.y + r + this.capsuleSegmentHeight,
      this.position.z
    );

    this.tempBox.makeEmpty();
    this.tempBox.expandByPoint(this.tempSegment.start);
    this.tempBox.expandByPoint(this.tempSegment.end);
    this.tempBox.min.addScalar(-r);
    this.tempBox.max.addScalar(r);

    const startPos = this.tempVec2.copy(this.tempSegment.start);

    this.bvh.shapecast({
      intersectsBounds: (box) => box.intersectsBox(this.tempBox),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(this.tempSegment, this.tempTriPoint, this.tempCapPoint);
        if (dist < r) {
          const depth = r - dist;
          const dir = this.tempVec.subVectors(this.tempCapPoint, this.tempTriPoint);
          if (dir.lengthSq() < 1e-8) {
            tri.getNormal(dir);
          } else {
            dir.normalize();
          }
          this.tempSegment.start.addScaledVector(dir, depth);
          this.tempSegment.end.addScaledVector(dir, depth);
        }
      },
    });

    const delta = this.tempVec.subVectors(this.tempSegment.start, startPos);
    const hitGround = delta.y > 0.0005 && Math.abs(delta.y) >= Math.hypot(delta.x, delta.z) * 0.45;

    this.position.add(delta);
    if (hitGround && this.velocity.y < 0) {
      this.velocity.y = 0;
    } else if (delta.y < -0.001 && this.velocity.y > 0) {
      this.velocity.y = 0;
    }

    return hitGround;
  }

  dispose(): void {
    if (this.colliderGeo) {
      this.colliderGeo.dispose();
      this.colliderGeo = null;
      this.bvh = null;
    }
  }
}

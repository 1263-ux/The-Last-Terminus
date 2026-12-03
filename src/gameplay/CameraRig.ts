import * as THREE from 'three';
import { CameraOverride } from '../core/types';

/**
 * Smooth third-person orbit camera supporting both click-drag orbit and pointer-lock,
 * plus smooth interpolation into Planning Mode or Cinematic Vista overrides.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private yaw = 0;
  private pitch = 0.28; // ~16 deg gentle downward look
  private distance = 6.2;
  private minDistance = 2.8;
  private maxDistance = 12.5;
  private defaultFov = 50;

  private currentPos = new THREE.Vector3(0, 3, 6);
  private currentTarget = new THREE.Vector3(0, 1, 0);
  private override: CameraOverride | null = null;
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private domElement: HTMLElement | null = null;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.defaultFov, aspect, 0.1, 600);
  }

  attach(domElement: HTMLElement): void {
    this.domElement = domElement;
    domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    domElement.addEventListener('wheel', this.onWheel, { passive: true });
  }

  detach(): void {
    if (this.domElement) {
      this.domElement.removeEventListener('pointerdown', this.onPointerDown);
      this.domElement.removeEventListener('wheel', this.onWheel);
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.domElement = null;
  }

  getYaw(): number {
    return this.yaw;
  }

  setOrbit(yaw: number, pitch = 0.28, distance = 6.2): void {
    this.yaw = yaw;
    this.pitch = THREE.MathUtils.clamp(pitch, -0.35, 1.15);
    this.distance = THREE.MathUtils.clamp(distance, this.minDistance, this.maxDistance);
  }

  setDistanceBounds(minDist: number, maxDist: number, currentDist?: number): void {
    this.minDistance = minDist;
    this.maxDistance = maxDist;
    if (currentDist !== undefined) {
      this.distance = THREE.MathUtils.clamp(currentDist, minDist, maxDist);
    }
  }

  snapToTarget(playerPos: THREE.Vector3): void {
    const target = new THREE.Vector3(playerPos.x, playerPos.y + 1.05, playerPos.z);
    const pos = this.computeOrbitPosition(target);
    this.currentTarget.copy(target);
    this.currentPos.copy(pos);
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
  }

  setOverride(override: CameraOverride | null): void {
    this.override = override;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    const clampedDt = Math.min(dt, 0.05);
    let desiredPos: THREE.Vector3;
    let desiredTarget: THREE.Vector3;
    let desiredFov = this.defaultFov;
    let speed = 7.5;

    if (this.override) {
      desiredPos = this.override.position;
      desiredTarget = this.override.target;
      desiredFov = this.override.fov ?? this.defaultFov;
      speed = this.override.lerpSpeed ?? 4.5;
    } else {
      desiredTarget = new THREE.Vector3(playerPos.x, playerPos.y + 1.05, playerPos.z);
      desiredPos = this.computeOrbitPosition(desiredTarget);
    }

    const alpha = 1 - Math.exp(-speed * clampedDt);
    this.currentPos.lerp(desiredPos, alpha);
    this.currentTarget.lerp(desiredTarget, alpha);

    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, desiredFov, alpha);
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  private computeOrbitPosition(target: THREE.Vector3): THREE.Vector3 {
    const horiz = Math.cos(this.pitch) * this.distance;
    const vert = Math.sin(this.pitch) * this.distance;
    return new THREE.Vector3(
      target.x + Math.sin(this.yaw) * horiz,
      target.y + vert,
      target.z + Math.cos(this.yaw) * horiz
    );
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    this.dragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.override) return;
    if (document.pointerLockElement === this.domElement) {
      this.yaw -= e.movementX * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * 0.0035, -0.32, 1.15);
      return;
    }
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.yaw -= dx * 0.0062;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0045, -0.32, 1.15);
  };

  private onPointerUp = (): void => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.override) return;
    this.distance = THREE.MathUtils.clamp(
      this.distance + e.deltaY * 0.005,
      this.minDistance,
      this.maxDistance
    );
  };
}

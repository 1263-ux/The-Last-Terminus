import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';

/**
 * Stylized Little Traveler avatar:
 * Supports seamless hot-swap to a Tripo Auto-Rig GLB (with Idle/Walk/Run/Jump clips)
 * while preserving the warm flickering explorer hip-lantern PointLight in all modes.
 */
export class PlayerAvatar {
  readonly group = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private proceduralGroup = new THREE.Group();
  private heroModelRoot: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private mixamoBones: {
    hips?: THREE.Object3D;
    spine?: THREE.Object3D;
    spine1?: THREE.Object3D;
    head?: THREE.Object3D;
    leftUpLeg?: THREE.Object3D;
    leftLeg?: THREE.Object3D;
    rightUpLeg?: THREE.Object3D;
    rightLeg?: THREE.Object3D;
    leftArm?: THREE.Object3D;
    leftForeArm?: THREE.Object3D;
    rightArm?: THREE.Object3D;
    rightForeArm?: THREE.Object3D;
  } = {};
  private boneRestQuat = new Map<THREE.Object3D, THREE.Quaternion>();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  private tmpQuat = new THREE.Quaternion();
  private targetQuat = new THREE.Quaternion();
  private actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    jump?: THREE.AnimationAction;
  } = {};
  private currentAction: THREE.AnimationAction | null = null;

  private scarfTail: THREE.Mesh;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private lanternLight: THREE.PointLight;
  private lanternCore: THREE.Mesh;
  private walkCycle = 0;

  constructor() {
    this.group.name = 'LittleTravelerAvatar';
    this.group.add(this.bodyPivot);
    this.bodyPivot.add(this.proceduralGroup);

    const cloakMat = new THREE.MeshStandardMaterial({
      color: '#325a5d',
      roughness: 0.78,
    });
    const scarfMat = new THREE.MeshStandardMaterial({
      color: '#c95e49',
      roughness: 0.72,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#f2d9bf',
      roughness: 0.65,
    });
    const hatMat = new THREE.MeshStandardMaterial({
      color: '#5a4231',
      roughness: 0.8,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: '#3f2c21',
      roughness: 0.85,
    });
    const packMat = new THREE.MeshStandardMaterial({
      color: '#9c6c40',
      roughness: 0.75,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#cfa052',
      metalness: 0.65,
      roughness: 0.35,
    });

    // Legs / boots
    const legGeo = new THREE.CapsuleGeometry(0.085, 0.18, 6, 10);
    this.leftLeg = new THREE.Mesh(legGeo, bootMat);
    this.leftLeg.position.set(-0.11, 0.18, 0);
    this.leftLeg.castShadow = true;

    this.rightLeg = new THREE.Mesh(legGeo, bootMat);
    this.rightLeg.position.set(0.11, 0.18, 0);
    this.rightLeg.castShadow = true;
    this.proceduralGroup.add(this.leftLeg, this.rightLeg);

    // Coat / cloak torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 0.5, 14), cloakMat);
    torso.position.y = 0.54;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.proceduralGroup.add(torso);

    // Scarf collar + trailing scarf tail
    const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.052, 10, 20), scarfMat);
    scarfCollar.rotation.x = Math.PI / 2;
    scarfCollar.position.y = 0.79;
    scarfCollar.castShadow = true;
    this.proceduralGroup.add(scarfCollar);

    this.scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.32, 0.045), scarfMat);
    this.scarfTail.position.set(0.08, 0.64, -0.22);
    this.scarfTail.rotation.x = 0.32;
    this.scarfTail.castShadow = true;
    this.proceduralGroup.add(this.scarfTail);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 16), skinMat);
    head.position.y = 0.96;
    head.castShadow = true;
    this.proceduralGroup.add(head);

    // Explorer beret / traveler cap
    const capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 18), hatMat);
    capBrim.position.set(0, 1.07, 0.02);
    capBrim.rotation.x = -0.1;
    capBrim.castShadow = true;

    const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hatMat);
    capCrown.position.set(0, 1.06, -0.01);
    capCrown.castShadow = true;
    this.proceduralGroup.add(capBrim, capCrown);

    // Subtle dark eyes so front direction is immediately clear
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#241b17', roughness: 0.4 });
    const eyeGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.065, 0.96, 0.165);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.065, 0.96, 0.165);
    this.proceduralGroup.add(leftEye, rightEye);

    // Explorer backpack + rolled map tube
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.3, 0.16), packMat);
    pack.position.set(0, 0.58, -0.21);
    pack.castShadow = true;
    this.proceduralGroup.add(pack);

    const mapRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: '#eadbc2', roughness: 0.85 })
    );
    mapRoll.rotation.z = Math.PI / 2;
    mapRoll.position.set(0, 0.76, -0.21);
    mapRoll.castShadow = true;
    this.proceduralGroup.add(mapRoll);

    // Hanging glowing mini brass lantern on pack side
    const lanternFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.12, 8), brassMat);
    lanternFrame.position.set(-0.2, 0.53, -0.16);
    this.proceduralGroup.add(lanternFrame);

    this.lanternCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 10, 10),
      new THREE.MeshStandardMaterial({
        color: '#ffe099',
        emissive: '#ffb84d',
        emissiveIntensity: 2.2,
        roughness: 0.2,
      })
    );
    this.lanternCore.position.set(-0.2, 0.53, -0.16);
    this.proceduralGroup.add(this.lanternCore);

    // Always active warm hip-lantern PointLight (stays lit even when Hero GLB is swapped in!)
    this.lanternLight = new THREE.PointLight('#ffbd63', 1.45, 6.2, 1.7);
    this.lanternLight.position.set(-0.22, 0.65, -0.22);
    this.bodyPivot.add(this.lanternLight);
  }

  async attachHeroGLB(assetLoader: AssetLoader, url: string, facingYawOffset = 0): Promise<boolean> {
    try {
      const info = await assetLoader.instantiateGLB(url, {
        castShadow: true,
        receiveShadow: true,
        alignBottomToZero: true,
      });

      if (this.heroModelRoot) {
        this.bodyPivot.remove(this.heroModelRoot);
      }

      // Normalize height to ~1.32m for consistent scale across Train, Desk, Garden, and Terminus
      const currentH = Math.max(info.size.y, 0.01);
      const scale = 1.32 / currentH;
      info.root.scale.setScalar(scale);
      info.root.rotation.y = facingYawOffset;

      // Center XZ cleanly after scaling
      info.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(info.root);
      if (!box.isEmpty()) {
        const cx = 0.5 * (box.min.x + box.max.x);
        const cz = 0.5 * (box.min.z + box.max.z);
        info.root.position.set(-cx, -box.min.y, -cz);
      }

      this.heroModelRoot = info.root;
      this.bodyPivot.add(this.heroModelRoot);
      this.proceduralGroup.visible = false;

      // Bind Mixamo humanoid skeleton bones if present for procedural skeletal locomotion
      this.mixamoBones = {};
      this.boneRestQuat.clear();
      this.heroModelRoot.traverse((obj) => {
        const n = obj.name.toLowerCase();
        const bind = (key: keyof typeof this.mixamoBones) => {
          this.mixamoBones[key] = obj;
          this.boneRestQuat.set(obj, obj.quaternion.clone());
        };
        if (n.endsWith('hips')) bind('hips');
        else if (n.endsWith('spine')) bind('spine');
        else if (n.endsWith('spine1')) bind('spine1');
        else if (n.endsWith('head')) bind('head');
        else if (n.endsWith('leftupleg')) bind('leftUpLeg');
        else if (n.endsWith('leftleg')) bind('leftLeg');
        else if (n.endsWith('rightupleg')) bind('rightUpLeg');
        else if (n.endsWith('rightleg')) bind('rightLeg');
        else if (n.endsWith('leftarm')) bind('leftArm');
        else if (n.endsWith('leftforearm')) bind('leftForeArm');
        else if (n.endsWith('rightarm')) bind('rightArm');
        else if (n.endsWith('rightforearm')) bind('rightForeArm');
      });

      if (info.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(this.heroModelRoot);
        this.actions = {};
        for (const clip of info.animations) {
          const name = clip.name.toLowerCase();
          const action = this.mixer.clipAction(clip);
          if (name.includes('idle') || name.includes('stand')) this.actions.idle = action;
          else if (name.includes('run') || name.includes('sprint')) this.actions.run = action;
          else if (name.includes('walk')) this.actions.walk = action;
          else if (name.includes('jump') || name.includes('fall')) this.actions.jump = action;
        }
        if (!this.actions.idle && info.animations[0]) {
          this.actions.idle = this.mixer.clipAction(info.animations[0]);
        }
        this.switchAction(this.actions.idle ?? null);
      }
      return true;
    } catch (err) {
      console.warn('[PlayerAvatar] Hero GLB unavailable, using fallback avatar:', err);
      this.proceduralGroup.visible = true;
      return false;
    }
  }

  private switchAction(next: THREE.AnimationAction | null): void {
    if (!next || next === this.currentAction) return;
    next.reset().fadeIn(0.18).play();
    this.currentAction?.fadeOut(0.18);
    this.currentAction = next;
  }

  private lerpBone(bone: THREE.Object3D | undefined, dx: number, dy: number, dz: number, alpha: number): void {
    if (!bone) return;
    const rest = this.boneRestQuat.get(bone);
    if (!rest) return;
    this.tmpEuler.set(dx, dy, dz, 'XYZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.targetQuat.copy(rest).multiply(this.tmpQuat);
    bone.quaternion.slerp(this.targetQuat, alpha);
  }

  update(dt: number, horizontalSpeed: number, grounded: boolean, elapsed: number): void {
    const moving = horizontalSpeed > 0.15;
    const hasMixamo = Boolean(this.mixamoBones.leftUpLeg && this.mixamoBones.rightUpLeg);

    if (this.heroModelRoot && this.mixer) {
      if (!grounded && this.actions.jump) {
        this.switchAction(this.actions.jump);
      } else if (horizontalSpeed > 4.2 && this.actions.run) {
        this.switchAction(this.actions.run);
      } else if (moving && this.actions.walk) {
        this.switchAction(this.actions.walk);
      } else if (this.actions.idle) {
        this.switchAction(this.actions.idle);
      }
      this.mixer.update(dt);
    } else if (this.heroModelRoot && hasMixamo) {
      // Tripo Mixamo skeleton has Hips rotated -90deg Y, so local Z swings limbs forward/back
      // and local X lowers arms naturally from A-pose toward the explorer's sides.
      const alpha = Math.min(1, dt * 11);
      const armDown = 0.28;
      if (moving && grounded) {
        this.walkCycle += dt * (4.8 + horizontalSpeed * 1.45);
        const s = Math.sin(this.walkCycle);
        const c = Math.cos(this.walkCycle);
        const strideAmp = Math.min(0.55, 0.26 + horizontalSpeed * 0.06);

        this.lerpBone(this.mixamoBones.leftUpLeg, 0, 0, s * strideAmp, alpha);
        this.lerpBone(this.mixamoBones.rightUpLeg, 0, 0, -s * strideAmp, alpha);
        this.lerpBone(this.mixamoBones.leftLeg, 0, 0, -Math.max(0, -c) * strideAmp * 0.75, alpha);
        this.lerpBone(this.mixamoBones.rightLeg, 0, 0, -Math.max(0, c) * strideAmp * 0.75, alpha);

        this.lerpBone(this.mixamoBones.leftArm, armDown, 0, -s * strideAmp * 0.65, alpha);
        this.lerpBone(this.mixamoBones.rightArm, -armDown, 0, s * strideAmp * 0.65, alpha);
        this.lerpBone(this.mixamoBones.leftForeArm, 0, 0, 0.18, alpha);
        this.lerpBone(this.mixamoBones.rightForeArm, 0, 0, 0.18, alpha);

        this.lerpBone(this.mixamoBones.spine, 0, -s * 0.08, 0.05, alpha);
        this.lerpBone(this.mixamoBones.head, 0, s * 0.05, -0.03, alpha);
        this.bodyPivot.position.y = Math.abs(c) * 0.045;
      } else if (!grounded) {
        this.lerpBone(this.mixamoBones.leftUpLeg, 0, 0, 0.35, alpha);
        this.lerpBone(this.mixamoBones.rightUpLeg, 0, 0, -0.22, alpha);
        this.lerpBone(this.mixamoBones.leftLeg, 0, 0, -0.45, alpha);
        this.lerpBone(this.mixamoBones.rightLeg, 0, 0, -0.25, alpha);
        this.lerpBone(this.mixamoBones.leftArm, 0.08, 0, 0.25, alpha);
        this.lerpBone(this.mixamoBones.rightArm, -0.08, 0, 0.25, alpha);
        this.lerpBone(this.mixamoBones.spine, 0, 0, 0.08, alpha);
        this.lerpBone(this.mixamoBones.head, 0, 0, -0.06, alpha);
      } else {
        const breath = Math.sin(elapsed * 2.1);
        this.lerpBone(this.mixamoBones.leftUpLeg, 0, 0, 0, alpha);
        this.lerpBone(this.mixamoBones.rightUpLeg, 0, 0, 0, alpha);
        this.lerpBone(this.mixamoBones.leftLeg, 0, 0, 0, alpha);
        this.lerpBone(this.mixamoBones.rightLeg, 0, 0, 0, alpha);
        this.lerpBone(this.mixamoBones.leftArm, armDown + breath * 0.02, 0, 0, alpha);
        this.lerpBone(this.mixamoBones.rightArm, -armDown - breath * 0.02, 0, 0, alpha);
        this.lerpBone(this.mixamoBones.leftForeArm, 0, 0, 0.12, alpha);
        this.lerpBone(this.mixamoBones.rightForeArm, 0, 0, 0.12, alpha);
        this.lerpBone(this.mixamoBones.spine, 0, 0, breath * 0.02, alpha);
        this.lerpBone(this.mixamoBones.head, 0, Math.sin(elapsed * 0.65) * 0.07, breath * 0.015, alpha);
        this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, breath * 0.01, alpha);
      }
    } else if (this.heroModelRoot) {
      // Static Hero GLB (unrigged) gets a subtle lively breathing/stride bob
      this.bodyPivot.position.y = moving && grounded
        ? Math.abs(Math.sin(elapsed * 9.5)) * 0.06
        : Math.sin(elapsed * 2.1) * 0.015;
    } else if (moving && grounded) {
      this.walkCycle += dt * (4.5 + horizontalSpeed * 1.4);
      const stride = Math.sin(this.walkCycle);
      this.leftLeg.rotation.x = stride * 0.55;
      this.rightLeg.rotation.x = -stride * 0.55;
      this.bodyPivot.position.y = Math.abs(Math.cos(this.walkCycle)) * 0.055;
      this.scarfTail.rotation.x = 0.42 + Math.sin(this.walkCycle * 1.1) * 0.16;
    } else if (!grounded) {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0.35, dt * 8);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, -0.25, dt * 8);
      this.scarfTail.rotation.x = THREE.MathUtils.lerp(this.scarfTail.rotation.x, 0.72, dt * 8);
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(
        this.bodyPivot.position.y,
        Math.sin(elapsed * 2.1) * 0.014,
        dt * 6
      );
      this.scarfTail.rotation.x = 0.28 + Math.sin(elapsed * 2.4) * 0.06;
    }

    // Gentle living flicker on the explorer's little lantern
    this.lanternLight.intensity = 1.4 + Math.sin(elapsed * 5.2) * 0.16;
    const mat = this.lanternCore.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 2.0 + Math.sin(elapsed * 4.7) * 0.25;
  }
}

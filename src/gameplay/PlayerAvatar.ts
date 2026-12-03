import * as THREE from 'three';

/**
 * Stylized Little Traveler avatar:
 * Independent explorer with warm cloak, scarf tail, explorer backpack, boots,
 * and a softly glowing brass lantern. Height ~1.18m to harmonize cleanly with
 * both the Sky Train and the miniature 8m ruler bridge.
 */
export class PlayerAvatar {
  readonly group = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private scarfTail: THREE.Mesh;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private lanternLight: THREE.PointLight;
  private lanternCore: THREE.Mesh;
  private walkCycle = 0;

  constructor() {
    this.group.name = 'LittleTravelerAvatar';
    this.group.add(this.bodyPivot);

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
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // Coat / cloak torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 0.5, 14), cloakMat);
    torso.position.y = 0.54;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyPivot.add(torso);

    // Scarf collar + trailing scarf tail
    const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.052, 10, 20), scarfMat);
    scarfCollar.rotation.x = Math.PI / 2;
    scarfCollar.position.y = 0.79;
    scarfCollar.castShadow = true;
    this.bodyPivot.add(scarfCollar);

    this.scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.32, 0.045), scarfMat);
    this.scarfTail.position.set(0.08, 0.64, -0.22);
    this.scarfTail.rotation.x = 0.32;
    this.scarfTail.castShadow = true;
    this.bodyPivot.add(this.scarfTail);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 16), skinMat);
    head.position.y = 0.96;
    head.castShadow = true;
    this.bodyPivot.add(head);

    // Explorer beret / traveler cap
    const capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 18), hatMat);
    capBrim.position.set(0, 1.07, 0.02);
    capBrim.rotation.x = -0.1;
    capBrim.castShadow = true;

    const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hatMat);
    capCrown.position.set(0, 1.06, -0.01);
    capCrown.castShadow = true;
    this.bodyPivot.add(capBrim, capCrown);

    // Subtle dark eyes so front direction is immediately clear
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#241b17', roughness: 0.4 });
    const eyeGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.065, 0.96, 0.165);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.065, 0.96, 0.165);
    this.bodyPivot.add(leftEye, rightEye);

    // Explorer backpack + rolled map tube
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.3, 0.16), packMat);
    pack.position.set(0, 0.58, -0.21);
    pack.castShadow = true;
    this.bodyPivot.add(pack);

    const mapRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: '#eadbc2', roughness: 0.85 })
    );
    mapRoll.rotation.z = Math.PI / 2;
    mapRoll.position.set(0, 0.76, -0.21);
    mapRoll.castShadow = true;
    this.bodyPivot.add(mapRoll);

    // Hanging glowing mini brass lantern on pack side
    const lanternFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.12, 8), brassMat);
    lanternFrame.position.set(-0.2, 0.53, -0.16);
    this.bodyPivot.add(lanternFrame);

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
    this.bodyPivot.add(this.lanternCore);

    this.lanternLight = new THREE.PointLight('#ffbd63', 1.4, 5.5, 1.8);
    this.lanternLight.position.set(-0.22, 0.6, -0.16);
    this.bodyPivot.add(this.lanternLight);
  }

  update(dt: number, horizontalSpeed: number, grounded: boolean, elapsed: number): void {
    const moving = horizontalSpeed > 0.15;
    if (moving && grounded) {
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
    this.lanternLight.intensity = 1.35 + Math.sin(elapsed * 5.2) * 0.14;
    const mat = this.lanternCore.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 2.0 + Math.sin(elapsed * 4.7) * 0.25;
  }
}

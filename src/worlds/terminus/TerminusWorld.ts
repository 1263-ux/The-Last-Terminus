import * as THREE from 'three';
import { GameWorld, WorldContext } from '../../core/WorldInterface';
import { SpawnPoint } from '../../core/types';
import {
  CloudSeaHandle,
  MotesHandle,
  createCloudSea,
  createFloatingMotes,
  createSkyDome,
} from '../../shaders/AtmosphereShaders';
import { tryPlaceHeroGLB } from '../../core/HeroPlacement';

/**
 * World 03: 云海尽头（最后一站 / The Last Terminus）
 * Pure exhibition & emotional finale:
 * - Warm golden sunset / twilight slate sky & boundless rolling Cloud Sea
 * - Real Tripo Vintage Sky Locomotive & Passenger Carriage parked alongside the arrival quay
 * - Monumental Limestone Clocktower Archway, brass lamp colonnade, vintage benches & signpost
 * - Railway tracks vanishing into the golden clouds at the Cliff Overlook
 * - Distant glowing silhouettes of Desk World (amber lamp) & Floating Garden (mint islands)
 * - Restrained cinematic pullback & warm resolved ending chord upon reaching the Overlook
 */
export class TerminusWorld implements GameWorld {
  readonly id = 'terminus' as const;

  private ctx!: WorldContext;
  private root = new THREE.Group();
  private colliders: THREE.Object3D[] = [];
  private cloudSea: CloudSeaHandle | null = null;
  private motes: MotesHandle | null = null;
  private clockHand: THREE.Object3D | null = null;
  private distantDeskGlow: THREE.PointLight | null = null;
  private distantGardenGroup: THREE.Group | null = null;
  private endingTriggered = false;
  private cinematicActive = false;
  private fallbackTrainGroup: THREE.Group | null = null;
  private fallbackClocktowerMeshes: THREE.Object3D[] = [];
  private fallbackLampMeshes: THREE.Object3D[] = [];

  async mount(ctx: WorldContext): Promise<SpawnPoint> {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.name = 'LastTerminusRoot';
    ctx.scene.add(this.root);

    this.colliders = [];
    this.fallbackTrainGroup = null;
    this.fallbackClocktowerMeshes = [];
    this.fallbackLampMeshes = [];
    this.endingTriggered = ctx.journey.getSnapshot().flags.terminusEndingSeen;
    this.cinematicActive = false;

    ctx.scene.fog = new THREE.FogExp2('#4b4761', 0.0052);
    ctx.controller.setSurfaceType('stone');
    ctx.cameraRig.setDistanceBounds(4.0, 14.0, 7.4);

    // 1. Sunset Gold & Twilight Starry 360 Skybox + Boundless Golden Cloud Sea
    const sky = createSkyDome({
      topColor: '#1f2b4d',
      midColor: '#6d5b7b',
      horizonColor: '#f5b878',
      sunColor: '#ffe3ab',
      sunDirection: new THREE.Vector3(0.0, 0.16, -0.98),
      radius: 320,
      panoramaUrl: './assets/skyboxes/terminus-twilight-sea.jpg',
      panoramaRotationY: Math.PI * 0.5,
    });
    this.root.add(sky);

    this.cloudSea = createCloudSea({
      baseColor: '#4c4c6e',
      crestColor: '#f6c387',
      fadeColor: '#e8aa6f',
      size: 560,
      speed: 0.08,
      opacity: 0.96,
    });
    this.cloudSea.mesh.position.y = -6.5;
    this.root.add(this.cloudSea.mesh);

    const hemi = new THREE.HemisphereLight('#ffd8a3', '#2e3554', 0.95);
    this.root.add(hemi);

    const sunsetSun = new THREE.DirectionalLight('#ffc982', 2.1);
    sunsetSun.position.set(6, 14, -48);
    sunsetSun.castShadow = true;
    sunsetSun.shadow.mapSize.set(2048, 2048);
    sunsetSun.shadow.camera.near = 4;
    sunsetSun.shadow.camera.far = 110;
    sunsetSun.shadow.camera.left = -28;
    sunsetSun.shadow.camera.right = 28;
    sunsetSun.shadow.camera.top = 28;
    sunsetSun.shadow.camera.bottom = -28;
    sunsetSun.shadow.bias = -0.0005;
    this.root.add(sunsetSun);

    const warmFill = new THREE.DirectionalLight('#7f8eb8', 0.5);
    warmFill.position.set(-14, 16, 26);
    this.root.add(warmFill);

    this.motes = createFloatingMotes({
      count: 150,
      spread: [36, 14, 72],
      center: [0, 4.5, -4],
      color: '#ffe2a6',
      size: 18,
      opacity: 0.65,
    });
    this.root.add(this.motes.points);

    // 2. Build Monumental Architecture & Storytelling Details
    this.buildPromenadeAndEndOfRails();
    this.buildParkedSkyTrainExterior();
    this.buildGrandColonnadeAndClocktower();
    this.buildDistantWorldSilhouettes();

    // 3. Mount Tripo Studio Hero GLBs (Sky Locomotive + Carriage, Clocktower Arch, Brass Lamps, Benches, Luggage, Cat)
    await this.loadHeroAssets();

    ctx.controller.rebuildColliders(this.colliders);

    ctx.controller.setFallHandler(-8, () => {
      ctx.controller.teleport(new THREE.Vector3(0, 0.4, 18), Math.PI);
    });

    // Interactions
    ctx.interactions.register({
      id: 'terminus-reboard',
      label: '登上天空列车 · 返回车厢',
      hint: '可随时重游任意一站',
      position: new THREE.Vector3(-4.2, 0.9, 20.0),
      radius: 2.8,
      active: true,
      onInteract: () => {
        ctx.setCameraOverride(null);
        ctx.requestWorldChange('train');
      },
    });

    ctx.interactions.register({
      id: 'terminus-timetable',
      label: '阅读终点站旧时刻表',
      hint: '最后一栏没有写下任何发车时间',
      position: new THREE.Vector3(3.6, 1.0, 14.5),
      radius: 2.4,
      active: true,
      onInteract: () => {
        ctx.audio.playInteract();
        ctx.openNarrativeNote({
          title: '云海尽头 · 旧时刻表',
          lines: [
            '「第一站：书桌之下 —— 曾被认真想象过的地方，依然保留着温度。」',
            '「第二站：失重花园 —— 换一个方向仰望，道路便在空中浮现。」',
            '「最终站：云海尽头 —— 列车在这里停靠，不是为了结束，而是让你有时间回望。」',
          ],
          signature: '—— 站台石碑刻字',
        });
      },
    });

    ctx.interactions.register({
      id: 'terminus-overlook-toggle',
      label: '在观景台眺望云海（切换观景镜头）',
      hint: '远方浮现着你曾走过的两个世界',
      position: new THREE.Vector3(0, 2.9, -31.0),
      radius: 3.4,
      active: true,
      onInteract: () => {
        this.toggleOverlookCamera();
      },
    });

    return {
      position: new THREE.Vector3(0, 0.3, 22.0),
      yaw: Math.PI, // Facing -Z straight down the golden sunset colonnade toward the Overlook
    };
  }

  private async loadHeroAssets(): Promise<void> {
    const lampPosts: [number, number, number][] = [];
    for (let lz = 20; lz >= -12; lz -= 8) {
      lampPosts.push([-4.6, 0, lz], [4.6, 0, lz]);
    }

    await Promise.all([
      tryPlaceHeroGLB(this.ctx, this.root, 'skyLocomotive', {
        position: [-6.6, -0.18, 6.8],
        rotationY: Math.PI,
        scale: 1.0,
        fallbackToHide: this.fallbackTrainGroup ?? undefined,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'skyPassengerCar', {
        position: [-6.6, -0.18, 18.2],
        rotationY: Math.PI / 2,
        scale: 0.96,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'terminusClocktowerArch', {
        position: [0, 0, -15.0],
        rotationY: 0,
        scale: 1.32,
        fallbackToHide: this.fallbackClocktowerMeshes,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'terminusBenchSignpost', {
        position: [3.85, 0, 10.6],
        rotationY: -Math.PI / 2,
        scale: 0.95,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'terminusBenchSignpost', {
        position: [-4.1, 2.4, -27.2],
        rotationY: 0.85,
        scale: 0.95,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationLuggageCluster', {
        position: [-3.85, 0, 21.0],
        rotationY: 0.72,
        scale: 0.85,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'heroOrangeCat', {
        position: [2.2, 2.4, -31.2],
        rotationY: Math.PI + 0.35,
        scale: 1.08,
      }),
      ...lampPosts.map(([lx, ly, lz], idx) =>
        tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
          position: [lx, ly, lz],
          rotationY: lx < 0 ? Math.PI / 2 : -Math.PI / 2,
          scale: 1.18,
          fallbackToHide: idx === 0 ? this.fallbackLampMeshes : undefined,
        })
      ),
    ]);
  }

  private addMesh(mesh: THREE.Mesh, collide = true): THREE.Mesh {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (!collide) mesh.userData.noCollide = true;
    this.root.add(mesh);
    if (collide) this.colliders.push(mesh);
    return mesh;
  }

  private buildPromenadeAndEndOfRails(): void {
    const stoneCream = new THREE.MeshStandardMaterial({ color: '#e4d5be', roughness: 0.85 });
    const stoneTrim = new THREE.MeshStandardMaterial({ color: '#b5a28c', roughness: 0.88 });
    const brass = new THREE.MeshStandardMaterial({ color: '#cfa35a', metalness: 0.7, roughness: 0.35 });
    const railMetal = new THREE.MeshStandardMaterial({ color: '#6b635d', metalness: 0.65, roughness: 0.45 });
    const sleeperWood = new THREE.MeshStandardMaterial({ color: '#4d3628', roughness: 0.88 });

    // Main Arrival Quay & Colonnade Promenade (z = +28 to -16, Y = 0)
    const mainQuay = new THREE.Mesh(new THREE.BoxGeometry(11.0, 2.4, 44.0), stoneCream);
    mainQuay.position.set(0, -1.2, 6.0);
    this.addMesh(mainQuay, true);

    // Subtle inlaid golden brass centerpiece strip guiding eyes effortlessly toward the Overlook
    const centerInlay = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 42.0), brass);
    centerInlay.position.set(0, 0.015, 5.5);
    this.addMesh(centerInlay, false);

    // Gentle grand ceremonial stairs rising from Y=0 (z=-16) to Overlook Y=2.4 (z=-24)
    const stairCount = 10;
    for (let i = 0; i < stairCount; i++) {
      const h = ((i + 1) / stairCount) * 2.4;
      const step = new THREE.Mesh(new THREE.BoxGeometry(9.6, h, 0.85), stoneCream);
      step.position.set(0, h * 0.5, -16.4 - i * 0.8);
      this.addMesh(step, true);
    }

    // Cloud-Sea Cliff Overlook Deck (z = -24 to -34.5, Y = 2.4)
    const overlook = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5.4, 3.2, 24), stoneCream);
    overlook.position.set(0, 2.4 - 1.6, -29.2);
    this.addMesh(overlook, true);

    // Curved low brass safety railing around the far rim of the Overlook
    const rimArc = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.09, 8, 28, Math.PI * 1.15), brass);
    rimArc.rotation.x = Math.PI / 2;
    rimArc.rotation.z = Math.PI * 0.92;
    rimArc.position.set(0, 3.3, -29.2);
    this.addMesh(rimArc, false);

    // Vintage station timetable board near arrival platform (with parchment face & brass frame)
    const boardStand = new THREE.Mesh(new THREE.BoxGeometry(1.48, 2.05, 0.16), stoneTrim);
    boardStand.position.set(3.6, 1.02, 14.5);
    boardStand.rotation.y = -0.35;
    this.addMesh(boardStand, true);

    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 1.55),
      new THREE.MeshStandardMaterial({
        color: '#f5e8ce',
        emissive: '#8f6434',
        emissiveIntensity: 0.25,
        roughness: 0.85,
      })
    );
    boardFace.position.set(3.55, 1.12, 14.59);
    boardFace.rotation.y = -0.35;
    this.addMesh(boardFace, false);

    // Railway tracks alongside the left quay, extending past the cliff and vanishing into the Cloud Sea!
    for (const rx of [-7.4, -5.8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 118), railMetal);
      rail.position.set(rx, -0.15, -18);
      this.addMesh(rail, false);
    }
    for (let rz = 32; rz >= -72; rz -= 2.0) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 0.28), sleeperWood);
      tie.position.set(-6.6, -0.24, rz);
      this.addMesh(tie, false);
    }

    // Warm vintage iron streetlamps along the promenade
    const lampGlow = new THREE.MeshStandardMaterial({
      color: '#fff0cc',
      emissive: '#ffbe66',
      emissiveIntensity: 2.3,
    });
    for (let lz = 20; lz >= -12; lz -= 8) {
      for (const sx of [-4.6, 4.6]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 8), railMetal);
        pole.position.set(sx, 1.8, lz);
        this.addMesh(pole, false);
        this.fallbackLampMeshes.push(pole);

        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), lampGlow);
        globe.position.set(sx, 3.7, lz);
        this.addMesh(globe, false);
        this.fallbackLampMeshes.push(globe);
      }
      const light = new THREE.PointLight('#ffc473', 4.0, 14, 1.5);
      light.position.set(0, 4.0, lz);
      this.root.add(light);
    }
  }

  private buildParkedSkyTrainExterior(): void {
    // Iconic parked Sky Train silhouette right beside the Arrival Quay (x = -6.6, z = 18)
    const bodyWood = new THREE.MeshStandardMaterial({ color: '#4c3224', roughness: 0.72 });
    const trimBrass = new THREE.MeshStandardMaterial({ color: '#d4a657', metalness: 0.72, roughness: 0.32 });
    const roofDark = new THREE.MeshStandardMaterial({ color: '#2b3242', roughness: 0.78 });
    const winGlow = new THREE.MeshStandardMaterial({
      color: '#ffedd0',
      emissive: '#ffba59',
      emissiveIntensity: 2.1,
    });

    const train = new THREE.Group();
    train.position.set(-6.6, 0, 18.0);
    this.root.add(train);
    this.fallbackTrainGroup = train;

    // Passenger carriage
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.0, 14.0), bodyWood);
    carBody.position.set(0, 1.9, 2.0);
    carBody.castShadow = true;
    train.add(carBody);

    const carRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 14.3, 12, 1, false, 0, Math.PI), roofDark);
    carRoof.rotation.z = Math.PI / 2;
    carRoof.rotation.y = Math.PI / 2;
    carRoof.position.set(0, 3.4, 2.0);
    train.add(carRoof);

    // Warm glowing carriage windows facing the quay
    for (let wz = -3.2; wz <= 7.2; wz += 2.6) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.15), winGlow);
      win.rotation.y = Math.PI / 2;
      win.position.set(1.47, 2.2, wz);
      train.add(win);
    }

    // Vintage locomotive nose in front (-Z)
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 6.2, 16), roofDark);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 1.85, -8.2);
    train.add(boiler);

    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 1.4, 12), trimBrass);
    chimney.position.set(0, 3.3, -9.8);
    train.add(chimney);

    const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 12), winGlow);
    headlamp.position.set(0, 2.1, -11.35);
    train.add(headlamp);

    const trainLight = new THREE.PointLight('#ffbe66', 6, 16);
    trainLight.position.set(-4.2, 2.5, 19.5);
    this.root.add(trainLight);
  }

  private buildGrandColonnadeAndClocktower(): void {
    const stone = new THREE.MeshStandardMaterial({ color: '#eadcc6', roughness: 0.84 });
    const brass = new THREE.MeshStandardMaterial({ color: '#d6a859', metalness: 0.72, roughness: 0.3 });

    // Five soaring limestone colonnade arches framing the sunset promenade & clocktower
    const archZs = [8, 2, -4, -10];
    for (const az of archZs) {
      for (const sx of [-4.6, 4.6]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 7.0, 12), stone);
        col.position.set(sx, 3.5, az);
        this.addMesh(col, true);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.52, 0.8), stone);
      beam.position.set(0, 7.15, az);
      this.addMesh(beam, false);
    }

    // Monumental Central Open-Arch Clocktower at z = -15 (colliders stay active, visuals swap to 12-terminus-clocktower-arch.glb)
    for (const sx of [-4.8, 4.8]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, 10.6, 2.1), stone);
      pier.position.set(sx, 5.3, -15.2);
      this.addMesh(pier, true);
      this.fallbackClocktowerMeshes.push(pier);
    }
    const towerUpper = new THREE.Mesh(new THREE.BoxGeometry(11.0, 3.8, 2.3), stone);
    towerUpper.position.set(0, 8.9, -15.2);
    this.addMesh(towerUpper, false);
    this.fallbackClocktowerMeshes.push(towerUpper);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.5, 5.6, 4), stone);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(0, 13.6, -15.2);
    this.addMesh(spire, false);
    this.fallbackClocktowerMeshes.push(spire);

    // Giant glowing brass clock face clearly visible down the golden colonnade
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 28),
      new THREE.MeshStandardMaterial({
        color: '#fff2d6',
        emissive: '#f0b65e',
        emissiveIntensity: 0.8,
      })
    );
    face.position.set(0, 8.9, -14.0);
    this.addMesh(face, false);
    this.fallbackClocktowerMeshes.push(face);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.13, 10, 32), brass);
    rim.position.set(0, 8.9, -13.99);
    this.addMesh(rim, false);
    this.fallbackClocktowerMeshes.push(rim);

    const handPivot = new THREE.Group();
    handPivot.position.set(0, 8.9, -13.95);
    const hand = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 1.18, 0.05),
      new THREE.MeshStandardMaterial({ color: '#2b2019' })
    );
    hand.position.y = 0.48;
    handPivot.add(hand);
    this.root.add(handPivot);
    this.clockHand = handPivot;
    this.fallbackClocktowerMeshes.push(handPivot);
  }

  private buildDistantWorldSilhouettes(): void {
    // Subtle, poetic distant silhouettes floating far across the Cloud Sea horizon (-Z)
    // Left Horizon: Warm Amber Lamp Glow & Book Silhouette (echoing World 01: Desk World)
    const deskSilhouette = new THREE.Group();
    deskSilhouette.position.set(-48, 3.0, -128);
    this.root.add(deskSilhouette);

    const bookSil = new THREE.Mesh(
      new THREE.BoxGeometry(14, 2.5, 10),
      new THREE.MeshStandardMaterial({ color: '#78687a', roughness: 0.9 })
    );
    deskSilhouette.add(bookSil);

    const lampBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 14, 14),
      new THREE.MeshStandardMaterial({
        color: '#ffe0a3',
        emissive: '#ffb852',
        emissiveIntensity: 2.5,
      })
    );
    lampBeacon.position.set(-2, 7.5, 0);
    deskSilhouette.add(lampBeacon);

    this.distantDeskGlow = new THREE.PointLight('#ffbd61', 12, 60);
    this.distantDeskGlow.position.set(-48, 10, -124);
    this.root.add(this.distantDeskGlow);

    // Right Horizon: Dreamy hazy Floating Garden islands (echoing World 02: Floating Garden)
    const gardenSil = new THREE.Group();
    gardenSil.position.set(56, 7.0, -142);
    this.root.add(gardenSil);
    this.distantGardenGroup = gardenSil;

    const islandMat = new THREE.MeshStandardMaterial({
      color: '#a9b5cc',
      emissive: '#6e8c99',
      emissiveIntensity: 0.35,
      roughness: 0.92,
      transparent: true,
      opacity: 0.78,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: '#c2d4d8',
      emissive: '#8fb8b5',
      emissiveIntensity: 0.3,
      roughness: 0.9,
      transparent: true,
      opacity: 0.82,
    });
    for (const [gx, gy, gz, gr] of [
      [0, 0, 0, 6.0],
      [11, 3.8, -7, 4.2],
      [-9, -2.5, 6, 4.4],
    ]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(gr, gr * 0.92, 1.4, 14), capMat);
      cap.position.set(gx, gy + 0.7, gz);
      const isle = new THREE.Mesh(new THREE.ConeGeometry(gr * 0.9, gr * 1.1, 8), islandMat);
      isle.rotation.x = Math.PI;
      isle.position.set(gx, gy - gr * 0.55, gz);
      gardenSil.add(cap, isle);
    }
  }

  private toggleOverlookCamera(): void {
    this.cinematicActive = !this.cinematicActive;
    if (this.cinematicActive) {
      this.ctx.setCameraOverride({
        position: new THREE.Vector3(9.5, 8.4, -19.5),
        target: new THREE.Vector3(0, 3.6, -42.0),
        fov: 46,
        lerpSpeed: 1.6,
      });
      this.ctx.showToast('静静眺望云海尽头……再按 [E] 可恢复自由漫步。', 'warm');
    } else {
      this.ctx.setCameraOverride(null);
    }
  }

  update(_dt: number, elapsed: number): void {
    this.cloudSea?.update(elapsed);
    this.motes?.update(elapsed);

    if (this.clockHand) {
      this.clockHand.rotation.z = -elapsed * 0.08;
    }

    if (this.distantGardenGroup) {
      this.distantGardenGroup.position.y = 8.5 + Math.sin(elapsed * 0.6) * 0.85;
    }

    if (this.distantDeskGlow) {
      this.distantDeskGlow.intensity = 12 + Math.sin(elapsed * 1.8) * 1.8;
    }

    // Trigger restrained emotional finale when the traveler walks out onto the Overlook
    const p = this.ctx.controller.position;
    if (!this.endingTriggered && p.z < -26.5) {
      this.endingTriggered = true;
      this.cinematicActive = true;
      this.ctx.audio.playEndingChord();
      this.ctx.journey.setFlag('terminusEndingSeen', true);
      this.ctx.setCameraOverride({
        position: new THREE.Vector3(9.5, 8.4, -19.5),
        target: new THREE.Vector3(0, 3.6, -42.0),
        fov: 46,
        lerpSpeed: 1.4,
      });
      this.ctx.openNarrativeNote({
        title: '抵达 · 天空列车的最后一站',
        lines: [
          '铁轨在这里轻轻消失于暖金色的云海之中。',
          '远方天际闪烁着台灯的暖黄与倒悬温室的微光——每一段认真走过的旅程，都留在了这片云海里。',
        ],
        signature: '感谢乘车 · 可继续留在云海漫步，或随时按 [M] 重游任意一站',
      });
    }
  }

  unmount(): void {
    this.ctx.setCameraOverride(null);
  }
}

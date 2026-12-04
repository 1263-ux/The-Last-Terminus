import * as THREE from 'three';
import { GameWorld, WorldContext } from '../../core/WorldInterface';
import { SpawnPoint, WORLD_CATALOG, WorldId } from '../../core/types';
import {
  CloudSeaHandle,
  MotesHandle,
  createCloudSea,
  createFloatingMotes,
  createSkyDome,
} from '../../shaders/AtmosphereShaders';
import { SKYBOX_PANORAMAS, TRAIN_JOURNEY_MAP_TEXTURE_URL } from '../../core/AssetCatalog';
import { tryPlaceHeroGLB } from '../../core/HeroPlacement';

/**
 * Shared Sky Train Carriage (Hub World):
 * Warm vintage wood & brass interior with panoramic windows overlooking an animated
 * golden-twilight Cloud Sea, physical Journey Map table, Keepsake Display Shelf,
 * anomalous slow-moving brass clock, and Departure Door.
 */
export class TrainWorld implements GameWorld {
  readonly id = 'train' as const;

  private ctx!: WorldContext;
  private root = new THREE.Group();
  private cloudSea: CloudSeaHandle | null = null;
  private motes: MotesHandle | null = null;
  private clockMinuteHand: THREE.Object3D | null = null;
  private clockHourHand: THREE.Object3D | null = null;
  private keepsakeMeshes: { id: string; obj: THREE.Object3D; light: THREE.PointLight }[] = [];
  private passingClouds: THREE.Group[] = [];
  private unsubscribeJourney: (() => void) | null = null;
  private fallbackBoothVisuals: THREE.Object3D[] = [];
  private fallbackCabinetMesh: THREE.Object3D | null = null;
  private orangeCatRoot: THREE.Object3D | null = null;
  private catPetTimer = 0;

  async mount(ctx: WorldContext): Promise<SpawnPoint> {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.name = 'TrainWorldRoot';
    ctx.scene.add(this.root);

    this.fallbackBoothVisuals = [];
    this.fallbackCabinetMesh = null;
    this.orangeCatRoot = null;
    this.catPetTimer = 0;

    ctx.scene.fog = new THREE.FogExp2('#2e334a', 0.0085);
    ctx.controller.setSurfaceType('wood');
    ctx.cameraRig.setDistanceBounds(2.4, 5.6, 4.1);

    // 1. Custom 360 Golden-Clouds Painterly Sky Dome & Animated Cloud Sea outside the windows
    const sky = createSkyDome({
      topColor: '#1b2742',
      midColor: '#485272',
      horizonColor: '#e9ad74',
      sunColor: '#ffd496',
      sunDirection: new THREE.Vector3(0.75, 0.22, -0.62),
      panoramaUrl: SKYBOX_PANORAMAS.train,
      panoramaRotationY: Math.PI * 0.45,
    });
    this.root.add(sky);

    this.cloudSea = createCloudSea({
      baseColor: '#4c5576',
      crestColor: '#f0bc88',
      fadeColor: '#d99e6b',
      size: 420,
      speed: 0.22,
      opacity: 0.95,
    });
    this.cloudSea.mesh.position.y = -4.2;
    this.root.add(this.cloudSea.mesh);

    // Drifting outside cloud puffs to give a subtle sense of gliding through the cloud rift
    this.buildPassingClouds();

    // Warm dust motes inside the carriage
    this.motes = createFloatingMotes({
      count: 65,
      spread: [4.6, 2.8, 12.5],
      center: [0, 1.7, 0],
      color: '#ffdf9e',
      size: 14,
      opacity: 0.55,
    });
    this.root.add(this.motes.points);

    // 2. Lighting (cozy warm cabin lamps + soft sunset fill through panoramic windows)
    const hemi = new THREE.HemisphereLight('#ffd8a6', '#2b2434', 0.85);
    this.root.add(hemi);

    const sunLight = new THREE.DirectionalLight('#ffbe78', 1.65);
    sunLight.position.set(18, 9, -8);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 45;
    sunLight.shadow.camera.left = -12;
    sunLight.shadow.camera.right = 12;
    sunLight.shadow.camera.top = 12;
    sunLight.shadow.camera.bottom = -12;
    sunLight.shadow.bias = -0.0005;
    this.root.add(sunLight);

    // 3. Build Carriage Architecture & Colliders
    const colliders = this.buildCarriageArchitecture();

    // 4. Build Interior Props: Journey Map Pedestal, Keepsake Shelf, Clock, Departure Door
    this.buildJourneyMapPedestal(colliders);
    this.buildKeepsakeShelf(colliders);
    this.buildAnomalousClock();
    this.buildDepartureDoor();

    // 5. Mount Tripo Studio Hero GLBs (velvet booths, relic cabinet, orange cat, luggage, coupled locomotive & carriage)
    await this.loadHeroAssets();

    // Register exact BVH colliders
    ctx.controller.rebuildColliders(colliders);
    ctx.controller.setFallHandler(-8, () => {
      ctx.controller.teleport(new THREE.Vector3(0, 0.2, 2.5), Math.PI);
    });

    // Keep keepsake shelf synchronized with JourneyState
    this.syncKeepsakes();
    this.unsubscribeJourney = ctx.journey.subscribe(() => this.syncKeepsakes());

    // Register Interactions
    ctx.interactions.register({
      id: 'train-map',
      label: '查看旅程地图',
      hint: '选择站点并查看旅程进度',
      position: new THREE.Vector3(-1.35, 1.0, -2.5),
      radius: 2.3,
      active: true,
      onInteract: () => {
        ctx.audio.playInteract();
        ctx.openJourneyMap();
      },
    });

    ctx.interactions.register({
      id: 'train-keepsakes',
      label: '端详纪念物陈列架',
      hint: '回味已到访世界的记忆',
      position: new THREE.Vector3(1.45, 1.0, -2.5),
      radius: 2.2,
      active: true,
      onInteract: () => {
        ctx.audio.playInteract();
        const snap = ctx.journey.getSnapshot();
        if (snap.keepsakes.length === 0) {
          ctx.showToast('陈列架还空着，正等待第一站的微缩纪念物。', 'warm');
        } else {
          const names: Record<string, string> = {
            'desk-map': '微缩手绘地图卷（书桌站）',
            'garden-seed': '微光玻璃花种（失重花园）',
            'terminus-ticket': '无名终点车票（云海尽头）',
          };
          const list = snap.keepsakes.map((k) => names[k] ?? k).join(' · ');
          ctx.showToast(`已珍藏纪念物：${list}`, 'keepsake');
        }
      },
    });

    ctx.interactions.register({
      id: 'train-orange-cat',
      label: '轻轻抚摸小橘猫',
      hint: '它正蜷在窗边晒着云海夕阳',
      position: new THREE.Vector3(-1.05, 0.6, 0.25),
      radius: 2.0,
      active: true,
      onInteract: () => {
        ctx.audio.playInteract();
        this.catPetTimer = 1.25;
        ctx.showToast('小橘猫舒服地呼噜起来，尾巴轻轻勾住了你的鞋尖。', 'warm');
      },
    });

    ctx.interactions.register({
      id: 'train-departure-door',
      label: '走向车门 · 前往下一站',
      hint: '直接启程前往当前推荐站点',
      position: new THREE.Vector3(0, 1.0, -6.1),
      radius: 2.3,
      active: true,
      onInteract: () => {
        const next = this.getRecommendedNextWorld();
        ctx.showToast(`列车即将停靠：${WORLD_CATALOG[next].title}`, 'warm');
        ctx.requestWorldChange(next);
      },
    });

    return {
      position: new THREE.Vector3(0, 0.15, 3.2),
      yaw: Math.PI, // Facing -Z toward the map, keepsake shelf & front door
    };
  }

  private async loadHeroAssets(): Promise<void> {
    await Promise.all([
      tryPlaceHeroGLB(this.ctx, this.root, 'trainVelvetBooth', {
        position: [-1.74, 0.0, 1.15],
        rotationY: Math.PI / 2,
        scale: 0.72,
        fallbackToHide: this.fallbackBoothVisuals,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'trainVelvetBooth', {
        position: [-1.74, 0.0, 3.55],
        rotationY: Math.PI / 2,
        scale: 0.72,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'trainVelvetBooth', {
        position: [1.74, 0.0, 2.35],
        rotationY: -Math.PI / 2,
        scale: 0.75,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'trainRelicCabinet', {
        position: [1.98, 0.0, -2.5],
        rotationY: -Math.PI / 2,
        scale: 0.85,
        fallbackToHide: this.fallbackCabinetMesh ?? undefined,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'heroOrangeCat', {
        position: [-1.05, 0.0, 0.25],
        rotationY: 0.68,
        scale: 1.05,
      }).then((obj) => {
        this.orangeCatRoot = obj;
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationLuggageCluster', {
        position: [1.62, 0.0, 6.5],
        rotationY: -0.58,
        scale: 0.78,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
        position: [-2.25, 0.0, 7.65],
        rotationY: 0.5,
        scale: 0.85,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
        position: [2.25, 0.0, 7.65],
        rotationY: -0.5,
        scale: 0.85,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'skyLocomotive', {
        position: [0, -0.55, -13.2],
        rotationY: Math.PI,
        scale: 1.0,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'skyPassengerCar', {
        position: [0, -0.55, 16.5],
        rotationY: Math.PI / 2,
        scale: 0.96,
      }),
    ]);
  }

  private getRecommendedNextWorld(): WorldId {
    const { flags } = this.ctx.journey.getSnapshot();
    if (!flags.deskTownLit) return 'desk';
    if (!flags.gardenVistaReached) return 'garden';
    return 'terminus';
  }

  private buildCarriageArchitecture(): THREE.Object3D[] {
    const colliders: THREE.Object3D[] = [];
    const woodDark = new THREE.MeshStandardMaterial({ color: '#4a3022', roughness: 0.78 });
    const woodWarm = new THREE.MeshStandardMaterial({ color: '#7b5034', roughness: 0.72 });
    const brass = new THREE.MeshStandardMaterial({ color: '#caa055', metalness: 0.72, roughness: 0.32 });
    const carpet = new THREE.MeshStandardMaterial({ color: '#7c3737', roughness: 0.92 });
    const velvet = new THREE.MeshStandardMaterial({ color: '#335958', roughness: 0.85 });
    const cream = new THREE.MeshStandardMaterial({ color: '#e6d6bc', roughness: 0.75 });
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#cfe7ff',
      transparent: true,
      opacity: 0.16,
      roughness: 0.1,
      metalness: 0.1,
    });

    const addSolid = (mesh: THREE.Mesh, collide = true) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (!collide) mesh.userData.noCollide = true;
      this.root.add(mesh);
      if (collide) colliders.push(mesh);
      return mesh;
    };

    // Main floor (5.4m wide x 15.6m long, including rear observation deck)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 15.6), woodDark);
    floor.position.set(0, -0.15, 0.5);
    addSolid(floor);

    // Center decorative carpet runner (visual only)
    const runner = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.02, 11.4), carpet);
    runner.position.set(0, 0.01, -0.5);
    addSolid(runner, false);

    // Subtle brass carpet trim strips
    for (const sx of [-0.9, 0.9]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.024, 11.4), brass);
      trim.position.set(sx, 0.012, -0.5);
      addSolid(trim, false);
    }

    // Lower side walls (wainscoting) along both sides (-6.8 to +5.2)
    for (const side of [-1, 1]) {
      const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.05, 12.2), woodWarm);
      lowerWall.position.set(side * 2.65, 0.525, -0.7);
      addSolid(lowerWall);

      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 12.2), brass);
      sill.position.set(side * 2.62, 1.08, -0.7);
      addSolid(sill, false);

      // Upper header beam
      const header = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.55, 12.2), woodDark);
      header.position.set(side * 2.65, 3.25, -0.7);
      addSolid(header, false);

      // Panoramic window pillars & glass panes
      const pillarZs = [-6.6, -4.2, -1.8, 0.6, 3.0, 5.2];
      for (const pz of pillarZs) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.0, 0.28), woodDark);
        pillar.position.set(side * 2.65, 2.05, pz);
        addSolid(pillar);
      }

      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 11.6), glass);
      glassPane.position.set(side * 2.66, 2.05, -0.7);
      addSolid(glassPane, false);

      // Luggage rack rail overhead
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 10.6), brass);
      rack.position.set(side * 2.25, 2.75, -0.7);
      addSolid(rack, false);
    }

    // Arched cabin ceiling (visual only so camera stays roomy)
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.22, 12.4), woodDark);
    ceiling.position.set(0, 3.6, -0.7);
    addSolid(ceiling, false);

    // Cream ceiling ribs
    for (let z = -5.5; z <= 4.5; z += 2.5) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, 0.18), cream);
      rib.position.set(0, 3.44, z);
      addSolid(rib, false);
    }

    // Front bulkhead wall (with center recess for brass departure door)
    for (const side of [-1, 1]) {
      const frontSide = new THREE.Mesh(new THREE.BoxGeometry(1.85, 3.6, 0.3), woodDark);
      frontSide.position.set(side * 1.8, 1.8, -6.8);
      addSolid(frontSide);
    }
    const frontTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 0.3), woodDark);
    frontTop.position.set(0, 3.02, -6.8);
    addSolid(frontTop, false);

    // Rear open-air observation balcony railing (z = +5.2 to +8.2)
    const rearRail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.0, 0.16), brass);
    rearRail.position.set(0, 0.5, 8.15);
    addSolid(rearRail);
    for (const side of [-1, 1]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 3.0), brass);
      sideRail.position.set(side * 2.6, 0.5, 6.7);
      addSolid(sideRail);
    }

    // Cozy velvet bench booths along the middle section (z = +0.5 to +4.2)
    // Colliders remain active while procedural visuals hide cleanly once 05-train-velvet-booth.glb loads
    for (const side of [-1, 1]) {
      for (const bz of [1.2, 3.4]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 1.35), velvet);
        seat.position.set(side * 2.05, 0.225, bz);
        addSolid(seat);
        this.fallbackBoothVisuals.push(seat);

        const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.92, 1.35), woodWarm);
        back.position.set(side * 2.42, 0.62, bz);
        addSolid(back, false);
        this.fallbackBoothVisuals.push(back);
      }

      // Small brass reading table between booths
      const table = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.68, 14), woodWarm);
      table.position.set(side * 2.02, 0.34, 2.3);
      addSolid(table);
      this.fallbackBoothVisuals.push(table);

      // Tiny warm table lamp
      const lampGlobe = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 12),
        new THREE.MeshStandardMaterial({
          color: '#ffe8b8',
          emissive: '#ffae45',
          emissiveIntensity: 2.2,
          roughness: 0.2,
        })
      );
      lampGlobe.position.set(side * 2.02, 0.82, 2.3);
      addSolid(lampGlobe, false);
      this.fallbackBoothVisuals.push(lampGlobe);
    }

    // Three warm brass overhead pendant lanterns
    const lampZs = [-4.2, -0.4, 3.2];
    for (const lz of lampZs) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), brass);
      stem.position.set(0, 3.2, lz);
      addSolid(stem, false);

      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 14, 14),
        new THREE.MeshStandardMaterial({
          color: '#fff0ca',
          emissive: '#ffba52',
          emissiveIntensity: 2.4,
          roughness: 0.25,
        })
      );
      globe.position.set(0, 2.86, lz);
      addSolid(globe, false);

      const light = new THREE.PointLight('#ffbe6b', 4.2, 11, 1.5);
      light.position.set(0, 2.65, lz);
      this.root.add(light);
    }

    // Trailing railway sleepers disappearing into the cloud sea behind the balcony
    const railMat = new THREE.MeshStandardMaterial({ color: '#6b5a4d', metalness: 0.45, roughness: 0.6 });
    for (const rx of [-0.95, 0.95]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 65), railMat);
      rail.position.set(rx, -0.35, 36);
      addSolid(rail, false);
    }
    for (let rz = 9.5; rz <= 56; rz += 2.2) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.28), woodDark);
      tie.position.set(0, -0.42, rz);
      addSolid(tie, false);
    }

    return colliders;
  }

  private buildJourneyMapPedestal(colliders: THREE.Object3D[]): void {
    const wood = new THREE.MeshStandardMaterial({ color: '#5c3a27', roughness: 0.72 });
    const brass = new THREE.MeshStandardMaterial({ color: '#cfa356', metalness: 0.72, roughness: 0.3 });
    const parchment = new THREE.MeshStandardMaterial({
      color: '#eeddc0',
      emissive: '#6e4c24',
      emissiveIntensity: 0.18,
      roughness: 0.75,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.88, 0.82), wood);
    base.position.set(-1.55, 0.44, -2.5);
    base.castShadow = true;
    base.receiveShadow = true;
    this.root.add(base);
    colliders.push(base);

    const mapBoard = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.05, 0.68), parchment);
    mapBoard.position.set(-1.55, 0.92, -2.5);
    mapBoard.rotation.z = -0.18;
    this.root.add(mapBoard);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.76), brass);
    frame.position.set(-1.55, 0.895, -2.5);
    frame.rotation.z = -0.18;
    this.root.add(frame);

    // Cozy walnut gallery paneling backing the right wall section (z = -4.2 to -0.8) like the concept art
    const galleryBackWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.15, 3.45), wood);
    galleryBackWall.position.set(2.56, 2.02, -2.5);
    galleryBackWall.receiveShadow = true;
    this.root.add(galleryBackWall);

    // Ornate wall-mounted vintage parchment Three-World Journey Map on the right gallery wall
    const wallFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, 2.16), wood);
    wallFrame.position.set(2.43, 2.04, -2.5);
    wallFrame.castShadow = true;
    this.root.add(wallFrame);

    const wallTrim = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.14, 2.06), brass);
    wallTrim.position.set(2.415, 2.04, -2.5);
    this.root.add(wallTrim);

    const wallMapMat = new THREE.MeshStandardMaterial({
      color: '#f2e4c9',
      emissive: '#4d351b',
      emissiveIntensity: 0.16,
      roughness: 0.72,
    });
    const wallMapCanvas = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.04), wallMapMat);
    wallMapCanvas.position.set(2.36, 2.04, -2.5);
    wallMapCanvas.rotation.y = -Math.PI / 2;
    this.root.add(wallMapCanvas);

    // Apply our bespoke hand-painted Three-World parchment cartography texture when loaded
    void this.ctx.assetLoader
      .loadTexture(TRAIN_JOURNEY_MAP_TEXTURE_URL)
      .then((tex) => {
        parchment.map = tex;
        parchment.color.set('#ffffff');
        parchment.needsUpdate = true;

        wallMapMat.map = tex;
        wallMapMat.color.set('#ffffff');
        wallMapMat.needsUpdate = true;
      })
      .catch(() => {
        // Keep warm cream parchment fallback
      });

    // Three miniature glowing station pins on the physical map table
    const colors = ['#e6a84f', '#7cd4b8', '#f5c689'];
    colors.forEach((col, i) => {
      const node = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 12, 12),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 2.0,
          roughness: 0.2,
        })
      );
      node.position.set(-1.55, 0.98, -2.72 + i * 0.22);
      this.root.add(node);
    });

    const mapLight = new THREE.PointLight('#ffca78', 1.6, 3.8);
    mapLight.position.set(-1.55, 1.4, -2.5);
    this.root.add(mapLight);
  }

  private buildKeepsakeShelf(colliders: THREE.Object3D[]): void {
    const wood = new THREE.MeshStandardMaterial({ color: '#5c3a27', roughness: 0.75 });
    const brass = new THREE.MeshStandardMaterial({ color: '#cfa356', metalness: 0.7, roughness: 0.35 });

    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.92, 1.75), wood);
    cabinet.position.set(1.85, 0.46, -2.5);
    cabinet.castShadow = true;
    cabinet.receiveShadow = true;
    this.root.add(cabinet);
    colliders.push(cabinet);
    this.fallbackCabinetMesh = cabinet;

    const specs: { id: string; z: number; color: string; shape: 'map' | 'seed' | 'ticket' }[] = [
      { id: 'desk-map', z: -3.02, color: '#f0b860', shape: 'map' },
      { id: 'garden-seed', z: -2.5, color: '#7ee6c4', shape: 'seed' },
      { id: 'terminus-ticket', z: -1.98, color: '#ffd996', shape: 'ticket' },
    ];

    this.keepsakeMeshes = [];
    for (const s of specs) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.06, 16), brass);
      pad.position.set(1.82, 0.95, s.z);
      this.root.add(pad);

      let geo: THREE.BufferGeometry;
      if (s.shape === 'map') {
        geo = new THREE.CylinderGeometry(0.055, 0.055, 0.28, 12);
      } else if (s.shape === 'seed') {
        geo = new THREE.OctahedronGeometry(0.11, 1);
      } else {
        geo = new THREE.BoxGeometry(0.2, 0.11, 0.03);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: s.color,
        emissive: s.color,
        emissiveIntensity: 1.6,
        roughness: 0.25,
      });
      const obj = new THREE.Mesh(geo, mat);
      obj.position.set(1.82, 1.15, s.z);
      if (s.shape === 'map') obj.rotation.z = Math.PI / 2;
      this.root.add(obj);

      const light = new THREE.PointLight(s.color, 1.2, 2.2);
      light.position.set(1.82, 1.25, s.z);
      this.root.add(light);

      this.keepsakeMeshes.push({ id: s.id, obj, light });
    }
  }

  private buildAnomalousClock(): void {
    const brass = new THREE.MeshStandardMaterial({ color: '#d4a652', metalness: 0.75, roughness: 0.3 });
    const faceMat = new THREE.MeshStandardMaterial({
      color: '#f5ead6',
      emissive: '#6e5026',
      emissiveIntensity: 0.25,
      roughness: 0.6,
    });
    const handMat = new THREE.MeshStandardMaterial({ color: '#2b1d15', roughness: 0.4 });

    const clockGroup = new THREE.Group();
    clockGroup.position.set(-1.8, 2.3, -6.62);
    this.root.add(clockGroup);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 10, 24), brass);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), faceMat);
    face.position.z = 0.01;
    clockGroup.add(rim, face);

    const hourPivot = new THREE.Group();
    hourPivot.position.z = 0.03;
    const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.015), handMat);
    hourHand.position.y = 0.07;
    hourPivot.add(hourHand);
    clockGroup.add(hourPivot);
    this.clockHourHand = hourPivot;

    const minPivot = new THREE.Group();
    minPivot.position.z = 0.04;
    const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.25, 0.015), handMat);
    minHand.position.y = 0.1;
    minPivot.add(minHand);
    clockGroup.add(minPivot);
    this.clockMinuteHand = minPivot;
  }

  private buildDepartureDoor(): void {
    const brass = new THREE.MeshStandardMaterial({ color: '#d8ab59', metalness: 0.75, roughness: 0.28 });
    const doorWood = new THREE.MeshStandardMaterial({ color: '#5d3924', roughness: 0.7 });
    const portalGlow = new THREE.MeshStandardMaterial({
      color: '#ffebd0',
      emissive: '#ffbc6b',
      emissiveIntensity: 1.8,
      transparent: true,
      opacity: 0.85,
    });

    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.38, 0.12), doorWood);
    doorPanel.position.set(0, 1.2, -6.78);
    this.root.add(doorPanel);

    const windowGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.25), portalGlow);
    windowGlow.position.set(0, 1.55, -6.71);
    this.root.add(windowGlow);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.22), brass);
    frameTop.position.set(0, 2.42, -6.72);
    this.root.add(frameTop);

    for (const sx of [-0.84, 0.84]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.42, 0.22), brass);
      jamb.position.set(sx, 1.21, -6.72);
      this.root.add(jamb);
    }

    const doorLight = new THREE.PointLight('#ffc87c', 2.4, 5.5);
    doorLight.position.set(0, 1.8, -6.1);
    this.root.add(doorLight);
  }

  private buildPassingClouds(): void {
    this.passingClouds = [];
    const puffMat = new THREE.MeshStandardMaterial({
      color: '#f4d3b0',
      emissive: '#8f5f47',
      emissiveIntensity: 0.22,
      roughness: 1.0,
      transparent: true,
      opacity: 0.78,
    });

    for (let i = 0; i < 14; i++) {
      const cluster = new THREE.Group();
      const side = i % 2 === 0 ? -1 : 1;
      cluster.position.set(
        side * (11 + Math.random() * 24),
        -2.5 + Math.random() * 6.5,
        -40 + i * 7.5
      );
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1.8 + Math.random() * 1.9, 10, 8), puffMat);
        puff.position.set((p - 1) * 2.1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.4);
        puff.scale.set(1.4, 0.65, 1.2);
        cluster.add(puff);
      }
      this.root.add(cluster);
      this.passingClouds.push(cluster);
    }
  }

  private syncKeepsakes(): void {
    const owned = this.ctx.journey.getSnapshot().keepsakes;
    for (const item of this.keepsakeMeshes) {
      const hasIt = owned.includes(item.id as 'desk-map' | 'garden-seed' | 'terminus-ticket');
      item.obj.visible = hasIt;
      item.light.intensity = hasIt ? 1.5 : 0;
    }
  }

  update(dt: number, elapsed: number): void {
    this.cloudSea?.update(elapsed);
    this.motes?.update(elapsed);

    // Anomalous clock drifts gently backwards
    if (this.clockMinuteHand) this.clockMinuteHand.rotation.z = elapsed * 0.32;
    if (this.clockHourHand) this.clockHourHand.rotation.z = elapsed * 0.04;

    // Gentle floating bob for earned keepsakes
    for (const item of this.keepsakeMeshes) {
      if (!item.obj.visible) continue;
      item.obj.rotation.y = elapsed * 0.75;
      item.obj.position.y = 1.15 + Math.sin(elapsed * 2.1 + item.obj.position.z) * 0.035;
    }

    // Living orange cat companion breathing & happy bounce when petted
    if (this.orangeCatRoot) {
      if (this.catPetTimer > 0) {
        this.catPetTimer = Math.max(0, this.catPetTimer - dt);
        const hop = Math.abs(Math.sin(this.catPetTimer * Math.PI * 3.0)) * 0.12;
        this.orangeCatRoot.position.y = hop;
        this.orangeCatRoot.scale.set(1.05, 1.05 + hop * 0.4, 1.05);
      } else {
        this.orangeCatRoot.position.y = 0;
        const breathe = 1.05 + Math.sin(elapsed * 2.3) * 0.018;
        this.orangeCatRoot.scale.set(1.05, breathe, 1.05);
      }
    }

    // Outside cloud clusters glide steadily past the carriage windows
    for (const cluster of this.passingClouds) {
      cluster.position.z += dt * 7.5;
      if (cluster.position.z > 55) {
        cluster.position.z = -55;
      }
    }
  }

  unmount(): void {
    this.unsubscribeJourney?.();
    this.unsubscribeJourney = null;
  }
}

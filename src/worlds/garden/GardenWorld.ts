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
 * World 02: 失重花园 (Floating Garden)
 * Signature verb: Observe spatial orientation -> discover non-obvious vertical route ->
 * descend floating roots -> cross inverted greenhouse skylight -> spiral up to Crown Vista.
 * Distinct mint/lavender/sky-blue palette with gentle 45s firefly cue & soft cloud fall recovery.
 */
export class GardenWorld implements GameWorld {
  readonly id = 'garden' as const;

  private ctx!: WorldContext;
  private root = new THREE.Group();
  private colliders: THREE.Object3D[] = [];
  private cloudSea: CloudSeaHandle | null = null;
  private motes: MotesHandle | null = null;

  private vistaReached = false;
  private reachedGreenhouse = false;
  private checkpoint = new THREE.Vector3(0, 6.3, 19.0);
  private entryWaitElapsed = 0;
  private fireflyCueActive = false;
  private fireflyGroup: THREE.Group | null = null;
  private fireflyPhase = 0;

  private floatingCrystals: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];
  private keepsakeSeed: THREE.Group | null = null;
  private crownFlowerGroup: THREE.Group | null = null;
  private fallbackIslandVisuals: THREE.Object3D[] = [];
  private fallbackSignpostVisuals: THREE.Object3D[] = [];

  async mount(ctx: WorldContext): Promise<SpawnPoint> {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.name = 'FloatingGardenRoot';
    ctx.scene.add(this.root);

    this.colliders = [];
    this.floatingCrystals = [];
    this.fallbackIslandVisuals = [];
    this.fallbackSignpostVisuals = [];
    this.vistaReached = ctx.journey.getSnapshot().flags.gardenVistaReached;
    this.reachedGreenhouse = this.vistaReached;
    this.entryWaitElapsed = 0;
    this.fireflyCueActive = false;
    this.checkpoint.set(0, 6.3, 19.0);

    ctx.scene.fog = new THREE.FogExp2('#4b6b8a', 0.0082);
    ctx.controller.setSurfaceType('stone');
    ctx.cameraRig.setDistanceBounds(3.8, 12.5, 7.6);

    // 1. Ethereal Sunlit Pastel-Sky 360 Panorama Atmosphere
    const sky = createSkyDome({
      topColor: '#355c87',
      midColor: '#7eb2d1',
      horizonColor: '#d9d4ee',
      sunColor: '#e8fff7',
      sunDirection: new THREE.Vector3(0.42, 0.52, -0.74),
      panoramaUrl: './assets/skyboxes/garden-pastel-sky.jpg',
    });
    this.root.add(sky);

    this.cloudSea = createCloudSea({
      baseColor: '#7591b8',
      crestColor: '#e4e8f7',
      fadeColor: '#c3d0e8',
      size: 460,
      speed: 0.09,
      opacity: 0.9,
    });
    this.cloudSea.mesh.position.y = -11;
    this.root.add(this.cloudSea.mesh);

    const hemi = new THREE.HemisphereLight('#dcfff5', '#524b78', 1.05);
    this.root.add(hemi);

    const sun = new THREE.DirectionalLight('#f2fffb', 1.55);
    sun.position.set(16, 26, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 85;
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    sun.shadow.bias = -0.0005;
    this.root.add(sun);

    // Gentle lavender fill from below to illuminate the inverted greenhouse interior
    const underFill = new THREE.DirectionalLight('#b79cf0', 0.65);
    underFill.position.set(-10, -14, 6);
    this.root.add(underFill);

    this.motes = createFloatingMotes({
      count: 130,
      spread: [44, 20, 56],
      center: [0, 6.5, 0],
      color: '#a8ffe5',
      size: 16,
      opacity: 0.6,
    });
    this.root.add(this.motes.points);

    // 2. Build the 4 Vertical Layers of Plan C
    this.buildEntryIslandAndBrokenBridge();
    this.buildFloatingRootsDescent();
    this.buildInvertedGreenhouse();
    this.buildAscendingSpiralToCrown();
    this.buildCrownVistaAndDistantIslands();
    this.buildBackupFireflyCue();

    // 3. Mount Tripo Studio Hero GLBs (Victorian Glass Conservatory, Floating Islands, Giant Lilies, Wisteria Gazebos)
    await this.loadHeroAssets();

    ctx.controller.rebuildColliders(this.colliders);

    // Cloud cushion soft fall recovery (returns to nearest safe island checkpoint)
    ctx.controller.setFallHandler(-7.5, () => {
      ctx.controller.teleport(this.checkpoint.clone(), Math.PI);
      ctx.audio.playInteract();
      ctx.showToast('失重云垫轻轻托住了你，已回到安全浮岛。', 'info');
    });

    // Interactions
    ctx.interactions.register({
      id: 'garden-return-entry',
      label: '返回天空列车',
      hint: '离开失重花园，回到车厢',
      position: new THREE.Vector3(-4.4, 6.8, 20.5),
      radius: 2.5,
      active: true,
      onInteract: () => ctx.requestWorldChange('train'),
    });

    ctx.interactions.register({
      id: 'garden-botanical-note',
      label: '查看温室照料记录',
      hint: '留在倒悬屋顶边缘的铜制植物名牌',
      position: new THREE.Vector3(3.6, 2.4, -0.5),
      radius: 2.3,
      active: true,
      onInteract: () => {
        ctx.audio.playInteract();
        ctx.openNarrativeNote({
          title: '温室照料者的铜牌记录',
          lines: [
            '「这座花园忘记了重力的方向。花朵向着云海绽放，根系却在空中织成道路。」',
            '「沿着发光的根向下走，再顺着花瓣阶梯盘旋而上，就能在最高处回望整座倒悬温室。」',
          ],
          signature: '—— 花园留下的旧铭牌',
        });
      },
    });

    ctx.interactions.register({
      id: 'garden-return-crown',
      label: '从花冠观景台返回列车',
      hint: '带着微光玻璃花种前往最终站',
      position: new THREE.Vector3(4.2, 10.9, -16.8),
      radius: 2.6,
      active: true,
      onInteract: () => ctx.requestWorldChange('train'),
    });

    return {
      position: new THREE.Vector3(0, 6.3, 19.6),
      yaw: Math.PI, // Facing -Z directly toward the Inverted Greenhouse landmark!
    };
  }

  private async loadHeroAssets(): Promise<void> {
    const islandSpecs: { pos: [number, number, number]; scale: number; rotY: number }[] = [
      { pos: [0, 6.0 - 5.95 * 1.48, 18.0], scale: 1.48, rotY: Math.PI },
      { pos: [0, 10.5 - 5.95 * 1.42, -18.5], scale: 1.42, rotY: 0.25 },
      { pos: [-16.0, 7.6 - 5.95 * 1.05, -2.5], scale: 1.05, rotY: 1.2 },
      { pos: [16.5, 8.8 - 5.95 * 1.1, -11.5], scale: 1.1, rotY: -0.9 },
      { pos: [-19, 12.5 - 5.95 * 1.5, -52], scale: 1.5, rotY: 0.7 },
      { pos: [15, 15.0 - 5.95 * 1.7, -64], scale: 1.7, rotY: 2.5 },
    ];

    const lilySpecs: { pos: [number, number, number]; scale: number; rotY: number }[] = [
      { pos: [4.2, 5.9, 14.8], scale: 0.72, rotY: 0.6 },
      { pos: [-4.6, 5.9, 15.2], scale: 0.65, rotY: -0.8 },
      { pos: [4.8, 1.9, 4.4], scale: 0.8, rotY: 2.2 },
      { pos: [-4.8, 1.9, -4.4], scale: 0.85, rotY: 0.9 },
      { pos: [-5.1, 10.4, -15.8], scale: 0.78, rotY: 1.5 },
      { pos: [5.0, 10.4, -19.5], scale: 0.82, rotY: -1.1 },
    ];

    await Promise.all([
      tryPlaceHeroGLB(this.ctx, this.root, 'gardenGlassConservatory', {
        position: [0, 10.45, -21.2],
        rotationY: 0,
        scale: 0.74,
        fallbackToHide: this.crownFlowerGroup ?? undefined,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'gardenWisteriaGazebo', {
        position: [-16.0, 7.5, -2.5],
        rotationY: 0.6,
        scale: 0.95,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'gardenWisteriaGazebo', {
        position: [16.5, 8.7, -11.5],
        rotationY: -0.8,
        scale: 1.0,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
        position: [-4.4, 6.0, 20.5],
        rotationY: 0.5,
        scale: 0.9,
        fallbackToHide: this.fallbackSignpostVisuals,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
        position: [4.2, 10.5, -16.8],
        rotationY: -0.7,
        scale: 0.9,
      }),
      ...islandSpecs.map((spec, idx) =>
        tryPlaceHeroGLB(this.ctx, this.root, 'gardenFloatingIsland', {
          position: spec.pos,
          rotationY: spec.rotY,
          scale: spec.scale,
          fallbackToHide: idx === 0 ? this.fallbackIslandVisuals : undefined,
        })
      ),
      ...lilySpecs.map((spec, idx) =>
        tryPlaceHeroGLB(this.ctx, this.root, 'gardenGiantLily', {
          position: spec.pos,
          rotationY: spec.rotY,
          scale: spec.scale,
        }).then((obj) => {
          if (obj) {
            this.floatingCrystals.push({ mesh: obj, baseY: spec.pos[1], phase: idx * 1.1 });
          }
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

  private createFloatingIsland(
    x: number,
    topY: number,
    z: number,
    radius: number,
    depth: number,
    topColor: string
  ): void {
    const topMat = new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.85 });
    const rockMat = new THREE.MeshStandardMaterial({ color: '#4c526b', roughness: 0.92 });

    // Flat walkable grassy/moss top cylinder (collider stays active; visual hides once sculpted island GLB loads)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.96, 0.55, 20), topMat);
    cap.position.set(x, topY - 0.275, z);
    this.addMesh(cap, true);
    this.fallbackIslandVisuals.push(cap);

    // Sculpted inverted basalt cone underside
    const underside = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.94, depth, 9), rockMat);
    underside.rotation.x = Math.PI;
    underside.position.set(x, topY - 0.55 - depth * 0.5, z);
    this.addMesh(underside, false);
    this.fallbackIslandVisuals.push(underside);
  }

  private buildEntryIslandAndBrokenBridge(): void {
    // Entry Floating Island (top Y = 6.0, centered at z = 18)
    this.createFloatingIsland(0, 6.0, 18.0, 6.8, 7.5, '#68a894');

    // Return to Train brass signpost tucked cleanly on the left edge (never blocks path!)
    const brass = new THREE.MeshStandardMaterial({ color: '#d8b46d', metalness: 0.65, roughness: 0.35 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 10), brass);
    post.position.set(-4.4, 7.1, 20.5);
    this.addMesh(post, false);
    this.fallbackSignpostVisuals.push(post);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 12),
      new THREE.MeshStandardMaterial({
        color: '#b8ffe8',
        emissive: '#6ce3bc',
        emissiveIntensity: 2.2,
      })
    );
    orb.position.set(-4.4, 8.3, 20.5);
    this.addMesh(orb, false);
    this.fallbackSignpostVisuals.push(orb);

    // Broken straight bridge extending toward the greenhouse (clearly snapped mid-air!)
    const stone = new THREE.MeshStandardMaterial({ color: '#c8d2de', roughness: 0.84 });
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 3.8), stone);
    bridgeDeck.position.set(0, 5.82, 10.6);
    this.addMesh(bridgeDeck, true);

    // Floating shattered debris stones drifting past the break (visual cue: straight path broken)
    const shards = [
      { pos: [-0.8, 5.4, 7.4], rot: [0.3, 0.4, -0.2], s: [0.9, 0.28, 0.8] },
      { pos: [0.9, 4.9, 6.3], rot: [-0.25, 0.8, 0.3], s: [0.75, 0.25, 0.7] },
      { pos: [-0.2, 4.2, 5.1], rot: [0.4, -0.3, 0.15], s: [0.6, 0.22, 0.55] },
    ];
    for (const sh of shards) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sh.s[0], sh.s[1], sh.s[2]), stone);
      m.position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
      m.rotation.set(sh.rot[0], sh.rot[1], sh.rot[2]);
      this.addMesh(m, false);
      this.floatingCrystals.push({ mesh: m, baseY: sh.pos[1], phase: Math.random() * 6 });
    }
  }

  private buildFloatingRootsDescent(): void {
    // Organic curving mossy root stepping stones descending from right side of Entry Island (Y=6.0)
    // down to the Inverted Greenhouse Roof (Y=2.0)
    const rootMat = new THREE.MeshStandardMaterial({ color: '#5c7c66', roughness: 0.88 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#a8ffe3',
      emissive: '#5ce3b7',
      emissiveIntensity: 1.7,
      roughness: 0.3,
    });

    const stepCount = 12;
    for (let i = 0; i < stepCount; i++) {
      const t = i / (stepCount - 1);
      // Smooth sweeping arc on the right flank: x from 5.6 -> 8.2 -> 5.4, z from 14.5 -> 3.6
      const x = 5.4 + Math.sin(t * Math.PI) * 3.0;
      const z = THREE.MathUtils.lerp(14.5, 3.6, t);
      const y = THREE.MathUtils.lerp(5.85, 2.05, t);

      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.15, 0.42, 12), rootMat);
      pad.position.set(x, y - 0.21, z);
      this.addMesh(pad, true);

      // Visual hanging tendril root beneath each pad
      const tendril = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4 + (i % 3) * 0.6, 7), rootMat);
      tendril.rotation.x = Math.PI;
      tendril.position.set(x, y - 1.5, z);
      this.addMesh(tendril, false);

      // Luminous mint guide spore beside every second root step (natural non-UI leading line!)
      if (i % 2 === 0) {
        const spore = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
        spore.position.set(x + 1.05, y + 0.55, z);
        this.addMesh(spore, false);
        this.floatingCrystals.push({ mesh: spore, baseY: y + 0.55, phase: i * 0.7 });
      }
    }
  }

  private buildInvertedGreenhouse(): void {
    // Centerpiece Landmark at (0, Y=2.0, 0):
    // The greenhouse is literally UPSIDE DOWN:
    // - Its solid brass/stone foundation flange sits on TOP as the walkable deck (Y=2.0)
    // - A wide luminous glass skylight sits flush in the center so players walk OVER glass looking DOWN
    // - Its curved glass dome, brass arches, upturned eaves, and lush upside-down blossoms hang BELOW!
    const flangeMat = new THREE.MeshStandardMaterial({ color: '#395a69', roughness: 0.76 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#cfa866', metalness: 0.68, roughness: 0.34 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#a8e8e2',
      emissive: '#357a7e',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.48,
      roughness: 0.15,
      metalness: 0.1,
    });
    const petalLavender = new THREE.MeshStandardMaterial({
      color: '#c3a4f5',
      emissive: '#7c5bc4',
      emissiveIntensity: 0.75,
      roughness: 0.45,
    });
    const petalMint = new THREE.MeshStandardMaterial({
      color: '#88f0cf',
      emissive: '#3db896',
      emissiveIntensity: 0.65,
      roughness: 0.45,
    });

    // Walkable top deck (11.5m x 11.5m square base at Y=2.0)
    // Outer stone foundation rim (4 segments framing central skylight)
    const rimThickness = 2.6;
    const outerSpan = 11.6;
    const innerSpan = outerSpan - rimThickness * 2;
    const rimConfigs: [number, number, number, number][] = [
      [0, outerSpan / 2 - rimThickness / 2, outerSpan, rimThickness],
      [0, -(outerSpan / 2 - rimThickness / 2), outerSpan, rimThickness],
      [outerSpan / 2 - rimThickness / 2, 0, rimThickness, innerSpan],
      [-(outerSpan / 2 - rimThickness / 2), 0, rimThickness, innerSpan],
    ];
    for (const [rx, rz, rw, rd] of rimConfigs) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.48, rd), flangeMat);
      slab.position.set(rx, 2.0 - 0.24, rz);
      this.addMesh(slab, true);
    }

    // Walkable translucent central glass skylight (flush at Y=2.0!)
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(innerSpan + 0.2, 0.14, innerSpan + 0.2), glassMat);
    skylight.position.set(0, 2.0 - 0.07, 0);
    this.addMesh(skylight, true);

    // Upward-facing drainage eaves & corner brass finials (visual inverted-architecture cues!)
    for (const sx of [-5.8, 5.8]) {
      for (const sz of [-5.8, 5.8]) {
        const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.35, 8), brassMat);
        finial.position.set(sx, 2.65, sz);
        this.addMesh(finial, false);
      }
    }

    // Hanging inverted greenhouse glass cupola & brass ribs BELOW Y=2.0
    const invertedDome = new THREE.Mesh(
      new THREE.SphereGeometry(5.3, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      glassMat
    );
    invertedDome.position.set(0, 1.8, 0);
    this.addMesh(invertedDome, false);

    // Brass structural arches curving underneath the dome
    for (let i = 0; i < 4; i++) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(5.35, 0.11, 8, 28, Math.PI), brassMat);
      arch.rotation.z = Math.PI;
      arch.rotation.y = (i * Math.PI) / 4;
      arch.position.set(0, 1.8, 0);
      this.addMesh(arch, false);
    }

    // Upside-down glowing giant blossoms hanging inside the inverted glass greenhouse!
    const flowerPositions: [number, number, number, number][] = [
      [0, -1.2, 0, 1.35],
      [-2.1, -0.5, 1.6, 0.9],
      [2.2, -0.7, -1.5, 0.95],
      [1.4, -0.4, 2.0, 0.78],
      [-1.8, -0.6, -1.9, 0.82],
    ];
    for (const [fx, fy, fz, fs] of flowerPositions) {
      const blossom = new THREE.Mesh(
        new THREE.ConeGeometry(0.95 * fs, 1.5 * fs, 7),
        fs > 1 ? petalLavender : petalMint
      );
      blossom.position.set(fx, fy, fz);
      this.addMesh(blossom, false);
    }

    const greenhouseGlow = new THREE.PointLight('#9cf5df', 8, 18, 1.4);
    greenhouseGlow.position.set(0, -0.6, 0);
    this.root.add(greenhouseGlow);

    // Small brass botanical plaque on the rim (story clue)
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.08), brassMat);
    plaque.position.set(3.8, 2.35, -0.5);
    plaque.rotation.y = -0.6;
    this.addMesh(plaque, false);
  }

  private buildAscendingSpiralToCrown(): void {
    // 24 generous floating lavender-stone & petal steps climbing smoothly on the left flank
    // from Inverted Greenhouse Roof (x=-5.6, y=2.0, z=-3.2) up to Crown Vista (x=0, y=10.5, z=-16.0)
    const stepStone = new THREE.MeshStandardMaterial({ color: '#9e8dc4', roughness: 0.78 });
    const rimMint = new THREE.MeshStandardMaterial({
      color: '#9cf5d8',
      emissive: '#47ba98',
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });

    const totalSteps = 26;
    for (let i = 0; i < totalSteps; i++) {
      const t = i / (totalSteps - 1);
      // Graceful outward left curve sweeping back to center axis at the Crown Vista
      const x = THREE.MathUtils.lerp(-5.8, -1.0, t) - Math.sin(t * Math.PI) * 4.4;
      const z = THREE.MathUtils.lerp(-3.5, -14.8, t) - Math.sin(t * Math.PI) * 2.2;
      const y = THREE.MathUtils.lerp(2.25, 10.42, t);

      const isLanding = i === 8 || i === 17;
      const rad = isLanding ? 2.15 : 1.55;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.85, 0.38, 12), stepStone);
      pad.position.set(x, y - 0.19, z);
      this.addMesh(pad, true);

      if (i % 4 === 0) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.96, 0.045, 6, 20), rimMint);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(x, y + 0.02, z);
        this.addMesh(ring, false);
      }
    }
  }

  private buildCrownVistaAndDistantIslands(): void {
    // Crown Vista Floating Island at (0, 10.5, -18.5)
    this.createFloatingIsland(0, 10.5, -18.5, 6.4, 8.0, '#78b8a8');

    // Monumental Giant Luminous Blossom crowning the far rim of the vista
    const flowerGroup = new THREE.Group();
    flowerGroup.position.set(0, 10.5, -22.2);
    this.root.add(flowerGroup);
    this.crownFlowerGroup = flowerGroup;

    const stemMat = new THREE.MeshStandardMaterial({ color: '#4d8776', roughness: 0.78 });
    const petalMat = new THREE.MeshStandardMaterial({
      color: '#d8c4ff',
      emissive: '#8f72e0',
      emissiveIntensity: 0.65,
      roughness: 0.35,
      side: THREE.DoubleSide,
    });
    const stamenMat = new THREE.MeshStandardMaterial({
      color: '#fff2b8',
      emissive: '#ffd573',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.8, 10), stemMat);
    stem.position.y = 1.4;
    flowerGroup.add(stem);

    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI * 2) / 8;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.8, 5), petalMat);
      petal.position.set(Math.cos(angle) * 1.15, 3.1, Math.sin(angle) * 1.15);
      petal.rotation.z = -Math.cos(angle) * 0.82;
      petal.rotation.x = Math.sin(angle) * 0.82;
      flowerGroup.add(petal);
    }

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16), stamenMat);
    core.position.y = 3.15;
    flowerGroup.add(core);

    const crownLight = new THREE.PointLight('#c6f7ea', 6.5, 16);
    crownLight.position.set(0, 14.2, -21.5);
    this.root.add(crownLight);

    // Floating Glass Garden Seed keepsake hovering at Crown center
    const seedGroup = new THREE.Group();
    seedGroup.position.set(0, 11.75, -18.5);
    const seedCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 1),
      new THREE.MeshStandardMaterial({
        color: '#a8ffe5',
        emissive: '#5ce6bd',
        emissiveIntensity: 2.0,
        roughness: 0.15,
      })
    );
    seedGroup.add(seedCrystal);
    this.root.add(seedGroup);
    this.keepsakeSeed = seedGroup;

    // Return-to-Train signpost at right edge of Crown Vista
    const brass = new THREE.MeshStandardMaterial({ color: '#d8b46d', metalness: 0.65, roughness: 0.35 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.1, 10), brass);
    post.position.set(4.2, 11.55, -16.8);
    this.addMesh(post, false);
    this.fallbackSignpostVisuals.push(post);

    // Distant floating horizon islands visible straight ahead (-Z) upon arriving at the Crown!
    const farIslands: [number, number, number, number, number, string][] = [
      [-18, 12.5, -52, 7.5, 10, '#85bfa8'],
      [14, 15.0, -64, 9.0, 13, '#9a96cf'],
      [-2, 18.5, -82, 11.0, 15, '#7bb8b0'],
      [30, 8.0, -38, 6.0, 9, '#8bc4b4'],
    ];
    for (const [ix, iy, iz, ir, id, col] of farIslands) {
      this.createFloatingIsland(ix, iy, iz, ir, id, col);
    }
  }

  private buildBackupFireflyCue(): void {
    const group = new THREE.Group();
    group.visible = false;
    const mat = new THREE.MeshStandardMaterial({
      color: '#c9ffea',
      emissive: '#6ef5ca',
      emissiveIntensity: 2.8,
    });
    for (let i = 0; i < 5; i++) {
      const fly = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mat);
      fly.position.set(Math.cos(i) * 0.4, Math.sin(i) * 0.3, i * 0.25);
      group.add(fly);
    }
    const light = new THREE.PointLight('#7cf5ce', 3.5, 8);
    group.add(light);
    this.root.add(group);
    this.fireflyGroup = group;
  }

  update(dt: number, elapsed: number): void {
    this.cloudSea?.update(elapsed);
    this.motes?.update(elapsed);

    for (const item of this.floatingCrystals) {
      item.mesh.position.y = item.baseY + Math.sin(elapsed * 1.8 + item.phase) * 0.16;
      item.mesh.rotation.y = elapsed * 0.6 + item.phase;
    }

    if (this.keepsakeSeed) {
      this.keepsakeSeed.rotation.y = elapsed * 1.1;
      this.keepsakeSeed.position.y = 11.75 + Math.sin(elapsed * 2.2) * 0.12;
    }

    if (this.crownFlowerGroup) {
      this.crownFlowerGroup.rotation.y = Math.sin(elapsed * 0.35) * 0.08;
    }

    const p = this.ctx.controller.position;

    // Update checkpoint once player reaches the Inverted Greenhouse roof
    if (!this.reachedGreenhouse && p.z < 5.2 && p.y < 3.5) {
      this.reachedGreenhouse = true;
      this.checkpoint.set(0, 2.35, 1.5);
      this.fireflyCueActive = false;
      if (this.fireflyGroup) this.fireflyGroup.visible = false;
      this.ctx.showToast('踏上了倒悬温室的玻璃天窗！沿着左侧花瓣阶梯继续盘旋向上。', 'info');
    }

    // Gentle 45-second Backup Firefly Cue if player lingers on Entry Island
    if (!this.reachedGreenhouse && !this.vistaReached) {
      this.entryWaitElapsed += dt;
      if (this.entryWaitElapsed >= 45 && !this.fireflyCueActive) {
        this.fireflyCueActive = true;
        if (this.fireflyGroup) this.fireflyGroup.visible = true;
        this.ctx.showToast('几缕微光萤火飘向了右侧悬垂的发光根系……', 'warm');
      }
    }

    if (this.fireflyCueActive && this.fireflyGroup) {
      this.fireflyPhase = (this.fireflyPhase + dt * 0.16) % 1;
      const t = this.fireflyPhase;
      const x = 4.2 + Math.sin(t * Math.PI) * 3.8;
      const z = THREE.MathUtils.lerp(15.2, 3.6, t);
      const y = THREE.MathUtils.lerp(6.8, 3.0, t) + Math.sin(elapsed * 4) * 0.25;
      this.fireflyGroup.position.set(x, y, z);
    }

    // Detect reaching Crown Vista!
    if (!this.vistaReached && p.y > 9.6 && p.z < -14.2) {
      this.vistaReached = true;
      this.checkpoint.set(0, 10.9, -17.5);
      this.ctx.audio.playKeepsake();
      this.ctx.journey.setFlag('gardenVistaReached', true);
      this.ctx.showToast(
        '抵达花冠观景台！拖动鼠标回望整座倒悬温室。获得纪念物：微光玻璃花种，已解锁最终站。',
        'keepsake'
      );
    }
  }

  unmount(): void {}
}

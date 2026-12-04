import * as THREE from 'three';
import { GameWorld, WorldContext } from '../../core/WorldInterface';
import { DESK_GLB_BY_ID } from '../../core/AssetCatalog';
import { PlacementSlotInfo, SpawnPoint } from '../../core/types';
import {
  MotesHandle,
  createFloatingMotes,
  createSkyDome,
} from '../../shaders/AtmosphereShaders';
import { tryPlaceHeroGLB } from '../../core/HeroPlacement';

/**
 * World 01: 书桌站《桌面以下》(Desk World)
 * Reuses the curated BelowTheDesk GLB kit:
 * - ruler-bridge-full-v01.glb (core bridge with embedded PNG centimeter markings)
 * - shopfront-v02.glb (Pencil-Case Town foreground boutique)
 * - town-row-v02.glb (Pencil-Case Town terraced skyline)
 * - desk-lamp-v01.glb (towering warm amber desk lamp landmark)
 * - cup-harbor-v03.glb (distant ceramic cup harbor landmark)
 * - ground-paper-v01.glb (desk paper sheet in the canyon valley)
 *
 * Core Loop:
 * Explore near book plateau -> inspect resting wooden ruler -> enter oblique Planning Mode ->
 * preview invalid vs valid fulcrum anchor -> confirm bridge placement -> cross real GLB bridge ->
 * arrive at Pencil-Case Town -> warm windows & lanterns ignite -> collect keepsake & return to Train.
 */
export class DeskWorld implements GameWorld {
  readonly id = 'desk' as const;

  private ctx!: WorldContext;
  private root = new THREE.Group();
  private staticColliders: THREE.Object3D[] = [];
  private motes: MotesHandle | null = null;

  // Bridge & Planning Mode state
  private restingRuler: THREE.Group | null = null;
  private restingRulerHalo: THREE.Mesh | null = null;
  private placedBridgeGlb: THREE.Group | null = null;
  private bridgeCollidable = false;
  private bridgeDropProgress = 1;
  private bridgeTargetY = 0;

  // Holographic placement preview objects
  private previewGroup = new THREE.Group();
  private previewBoard: THREE.Mesh | null = null;
  private anchorRings: THREE.Mesh[] = [];
  private selectedSlotIndex = 1; // Default to valid main fulcrum so player sees contrast immediately

  // Town arrival world response
  private townWindowMaterials: THREE.MeshStandardMaterial[] = [];
  private townLanternLights: THREE.PointLight[] = [];
  private townLanternGlobes: THREE.MeshStandardMaterial[] = [];
  private windmillBlades: THREE.Group | null = null;
  private keepsakeVisual: THREE.Group | null = null;
  private fallbackCaseRim: THREE.Object3D | null = null;
  private fallbackSignpostMeshes: THREE.Object3D[] = [];
  private townGlowProgress = 0;
  private townArrivalTriggered = false;

  private readonly plateauY = 2.0;

  private readonly placementSlots: (PlacementSlotInfo & {
    pos: THREE.Vector3;
    rotY: number;
    scaleZ: number;
  })[] = [
    {
      id: 'slot-skew',
      label: '偏斜书沿（左侧）',
      valid: false,
      reason: '距离与角度偏斜，尺端无法稳固搭在对岸支点上。',
      pos: new THREE.Vector3(-2.6, 2.08, 0.9),
      rotY: 0.36,
      scaleZ: 0.72,
    },
    {
      id: 'slot-main-fulcrum',
      label: '书谷双支点（正中主道）',
      valid: true,
      reason: '两端稳固卡合书脊支点，可安全通行至铅笔盒小镇。',
      pos: new THREE.Vector3(0, 2.08, 0),
      rotY: 0,
      scaleZ: 1.0,
    },
  ];

  async mount(ctx: WorldContext): Promise<SpawnPoint> {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.name = 'DeskWorldRoot';
    ctx.scene.add(this.root);

    this.staticColliders = [];
    this.townWindowMaterials = [];
    this.townLanternLights = [];
    this.townLanternGlobes = [];

    const flags = ctx.journey.getSnapshot().flags;
    this.townArrivalTriggered = flags.deskTownLit;
    this.townGlowProgress = flags.deskTownLit ? 1 : 0;

    ctx.scene.fog = new THREE.FogExp2('#273245', 0.012);
    ctx.controller.setSurfaceType('paper');
    ctx.cameraRig.setDistanceBounds(3.5, 11.5, 7.2);

    // 1. Cozy Dusk Writer's Study 360 Panorama & Warm Ambient + Lamp Key Light
    const sky = createSkyDome({
      topColor: '#19263a',
      midColor: '#2c3d55',
      horizonColor: '#6d5446',
      sunColor: '#f5b762',
      sunDirection: new THREE.Vector3(-0.65, 0.38, -0.55),
      panoramaUrl: './assets/skyboxes/desk-warm-study.jpg',
      panoramaTint: '#d8cfc4',
    });
    this.root.add(sky);

    const hemi = new THREE.HemisphereLight('#f2c78a', '#263850', 0.78);
    this.root.add(hemi);

    // Warm golden desk lamp directional key light
    const keyLight = new THREE.DirectionalLight('#ffd089', 1.85);
    keyLight.position.set(-14, 17, -4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -24;
    keyLight.shadow.camera.right = 24;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    keyLight.shadow.bias = -0.0005;
    this.root.add(keyLight);

    // Cool night window rim light from behind-right
    const coolRim = new THREE.DirectionalLight('#6c95c9', 0.65);
    coolRim.position.set(16, 12, 18);
    this.root.add(coolRim);

    // Warm golden dust motes floating in the lamp beam
    this.motes = createFloatingMotes({
      count: 110,
      spread: [32, 10, 34],
      center: [0, 4.5, -2],
      color: '#ffda94',
      size: 16,
      opacity: 0.55,
    });
    this.root.add(this.motes.points);

    // 2. Build Desk Tabletop, Book Canyon Architecture, Side Terrace & Return Stairs
    this.buildDeskAndBooks();
    this.buildStationSignposts();
    this.buildFulcrumAnchors();
    this.buildRestingRuler();
    this.buildPlacementPreview();
    this.buildTownPlazaDetails();

    // 3. Load and integrate all 6 real BelowTheDesk production GLBs in parallel
    await this.loadCuratedGlbAssets();

    // Sync initial bridge state if already placed in saved JourneyState
    if (flags.deskBridgePlaced && this.placedBridgeGlb) {
      this.placedBridgeGlb.visible = true;
      this.placedBridgeGlb.position.y = this.bridgeTargetY;
      this.bridgeCollidable = true;
      this.bridgeDropProgress = 1;
      if (this.restingRuler) this.restingRuler.visible = false;
      if (this.restingRulerHalo) this.restingRulerHalo.visible = false;
    }

    this.applyTownGlow(this.townGlowProgress);
    this.rebuildAllColliders();

    // Safe fall recovery if player somehow leaves the desk edge
    ctx.controller.setFallHandler(-6, () => {
      ctx.controller.teleport(new THREE.Vector3(0, this.plateauY + 0.3, 9.5), Math.PI);
      ctx.showToast('微风将你轻轻托回书本平台。', 'info');
    });

    // 4. Register Interactions
    this.registerInteractions();

    return {
      position: new THREE.Vector3(0, this.plateauY + 0.25, 11.4),
      yaw: Math.PI, // Facing -Z: directly looking across the Book Chasm toward Pencil-Case Town!
    };
  }

  private addSolidMesh(mesh: THREE.Mesh, collide = true): THREE.Mesh {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (!collide) mesh.userData.noCollide = true;
    this.root.add(mesh);
    if (collide) this.staticColliders.push(mesh);
    return mesh;
  }

  private buildDeskAndBooks(): void {
    const deskWood = new THREE.MeshStandardMaterial({ color: '#7a5233', roughness: 0.82 });
    const coverTeal = new THREE.MeshStandardMaterial({ color: '#2e5855', roughness: 0.8 });
    const coverWine = new THREE.MeshStandardMaterial({ color: '#7c4343', roughness: 0.82 });
    const coverOchre = new THREE.MeshStandardMaterial({ color: '#9c7140', roughness: 0.8 });
    const pageCream = new THREE.MeshStandardMaterial({ color: '#eadbc2', roughness: 0.88 });
    const ribbonGold = new THREE.MeshStandardMaterial({ color: '#cfa14e', roughness: 0.65 });
    const eraserPink = new THREE.MeshStandardMaterial({ color: '#d78a7f', roughness: 0.86 });
    const eraserSleeve = new THREE.MeshStandardMaterial({ color: '#33526e', roughness: 0.78 });

    // Vast warm honey wooden desktop below (Y = 0)
    const desktop = new THREE.Mesh(new THREE.BoxGeometry(90, 1.0, 90), deskWood);
    desktop.position.set(0, -0.5, -5);
    this.addSolidMesh(desktop, true);

    // Helper: handcrafted hardcover book with layered pages, spine & overhanging cover
    const createBook = (
      x: number,
      bottomY: number,
      z: number,
      w: number,
      h: number,
      d: number,
      coverMat: THREE.Material,
      spineOnLeft = true
    ) => {
      // Main walkable top cover
      const topCover = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), coverMat);
      topCover.position.set(x, bottomY + h - 0.07, z);
      this.addSolidMesh(topCover, true);

      // Bottom cover overhang
      const bottomCover = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), coverMat);
      bottomCover.position.set(x, bottomY + 0.07, z);
      this.addSolidMesh(bottomCover, true);

      // Inner cream page block
      const pages = new THREE.Mesh(new THREE.BoxGeometry(w - 0.35, h - 0.28, d - 0.35), pageCream);
      pages.position.set(x, bottomY + h * 0.5, z);
      this.addSolidMesh(pages, true);

      // Rounded cloth spine along one flank (tucked smoothly between top & bottom covers)
      const spineX = spineOnLeft ? x - w * 0.5 : x + w * 0.5;
      const spine = new THREE.Mesh(
        new THREE.CylinderGeometry(h * 0.5, h * 0.5, d, 16),
        coverMat
      );
      spine.rotation.x = Math.PI / 2;
      spine.position.set(spineX, bottomY + h * 0.5, z);
      this.addSolidMesh(spine, false);

      // Subtle horizontal page-layer grooves
      for (let i = 1; i <= 3; i++) {
        const lineY = bottomY + 0.2 + ((h - 0.4) * i) / 4;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.03, d - 0.26), ribbonGold);
        rib.position.set(x, lineY, z);
        this.addSolidMesh(rib, false);
      }
    };

    // NEAR BOOK PLATEAU (z = +3.8 to +15.0, top surface Y = 2.0)
    createBook(0, 0, 9.4, 15.6, this.plateauY, 11.2, coverTeal, true);

    // Gold bookmark ribbon trailing gracefully down into the chasm edge
    const bookmark = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.03, 3.2), ribbonGold);
    bookmark.position.set(2.4, this.plateauY + 0.02, 5.6);
    this.addSolidMesh(bookmark, false);

    // OPTIONAL SIDE OBSERVATION TERRACE: stacked books on the right of Near Plateau
    // Gentle 0.32m book steps so the capsule controller climbs effortlessly
    const stepBooks = [
      { x: 5.5, y: 2.0, z: 10.6, w: 3.2, h: 0.34, d: 2.2, mat: coverOchre },
      { x: 6.4, y: 2.34, z: 9.2, w: 3.4, h: 0.36, d: 2.4, mat: coverWine },
      { x: 7.2, y: 2.7, z: 7.5, w: 3.8, h: 0.38, d: 2.8, mat: coverOchre },
      { x: 7.8, y: 3.08, z: 5.4, w: 4.4, h: 0.42, d: 3.6, mat: coverWine },
    ];
    for (const b of stepBooks) {
      createBook(b.x, b.y, b.z, b.w, b.h, b.d, b.mat, false);
    }

    // Little handwritten folded paper note + paper airplane on the Observation Terrace (Y = 3.5)
    const notePaper = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.04, 0.55),
      new THREE.MeshStandardMaterial({
        color: '#fff3d6',
        emissive: '#f0b85c',
        emissiveIntensity: 0.55,
        roughness: 0.75,
      })
    );
    notePaper.position.set(7.5, 3.53, 5.1);
    notePaper.rotation.y = -0.35;
    this.addSolidMesh(notePaper, false);

    // Origami paper airplane overlooking the chasm
    const planeGeo = new THREE.ConeGeometry(0.32, 1.05, 3);
    planeGeo.rotateX(-Math.PI / 2);
    const airplane = new THREE.Mesh(planeGeo, pageCream);
    airplane.position.set(8.6, 3.65, 4.4);
    airplane.rotation.y = 0.55;
    airplane.scale.set(1.2, 0.35, 1);
    this.addSolidMesh(airplane, false);

    // FAR BOOK PLATEAU (Pencil-Case Town ground: z = -3.8 to -22.0, top surface Y = 2.0)
    createBook(0, 0, -12.9, 26.5, this.plateauY, 18.2, coverWine, false);

    // Deep-teal Pencil-Case Town outer rim/zipper framing the far horizon (hides once 07-desk-pencil-case-shell.glb loads)
    const caseRim = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.85, 0.9), coverTeal);
    caseRim.position.set(0, this.plateauY + 0.42, -21.6);
    this.addSolidMesh(caseRim, true);
    this.fallbackCaseRim = caseRim;

    // ANTI-SOFT-LOCK RETURN STAIRS inside the chasm valley (hugging near book edge at x = -5.5)
    // Allows walking right back onto the Near Book Plateau if the player explores down in the valley
    for (let i = 0; i < 6; i++) {
      const stepH = (i + 1) * (this.plateauY / 6);
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, stepH, 0.82), pageCream);
      step.position.set(-5.6, stepH * 0.5, 0.4 + i * 0.62);
      this.addSolidMesh(step, true);
    }

    // Giant Stationery Props flanking the valley to amplify miniature scale wonder
    // 1. Giant wooden hexagonal pencil resting at an angle on the left valley floor
    const pencilBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 13.5, 6),
      new THREE.MeshStandardMaterial({ color: '#d89b3c', roughness: 0.65 })
    );
    pencilBody.rotation.z = Math.PI / 2;
    pencilBody.rotation.y = 0.42;
    pencilBody.position.set(-10.5, 0.45, 1.2);
    this.addSolidMesh(pencilBody, true);

    const pencilTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: '#e6c59c', roughness: 0.8 })
    );
    pencilTip.rotation.z = -Math.PI / 2;
    pencilTip.rotation.y = 0.42;
    pencilTip.position.set(-3.7, 0.45, -1.7);
    this.addSolidMesh(pencilTip, false);

    // 2. Giant sleeved pink rubber eraser near the right side of the chasm
    const eraser = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 1.5), eraserPink);
    eraser.position.set(10.5, 0.525, 0.6);
    eraser.rotation.y = -0.3;
    this.addSolidMesh(eraser, true);

    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.09, 1.56), eraserSleeve);
    sleeve.position.set(10.8, 0.545, 0.7);
    sleeve.rotation.y = -0.3;
    this.addSolidMesh(sleeve, false);
  }

  private buildStationSignposts(): void {
    this.fallbackSignpostMeshes = [];
    const brass = new THREE.MeshStandardMaterial({ color: '#d6a857', metalness: 0.72, roughness: 0.3 });
    const teal = new THREE.MeshStandardMaterial({ color: '#2b5553', roughness: 0.75 });
    const glow = new THREE.MeshStandardMaterial({
      color: '#ffefc7',
      emissive: '#ffbe61',
      emissiveIntensity: 2.0,
    });

    const createSignpost = (x: number, y: number, z: number) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 10), brass);
      post.position.set(x, y + 1.1, z);
      this.addSolidMesh(post, false);
      this.fallbackSignpostMeshes.push(post);

      const board = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 0.08), teal);
      board.position.set(x, y + 1.95, z);
      this.addSolidMesh(board, false);
      this.fallbackSignpostMeshes.push(board);

      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), glow);
      lantern.position.set(x, y + 2.38, z);
      this.addSolidMesh(lantern, false);
      this.fallbackSignpostMeshes.push(lantern);

      const light = new THREE.PointLight('#ffbf69', 2.0, 6.5);
      light.position.set(x, y + 2.4, z);
      this.root.add(light);
    };

    // Arrival station return signpost on Near Plateau
    createSignpost(-4.2, this.plateauY, 12.6);
    // Town plaza return signpost on Far Plateau
    createSignpost(5.2, this.plateauY, -7.2);
  }

  private buildFulcrumAnchors(): void {
    const brass = new THREE.MeshStandardMaterial({
      color: '#e0b35e',
      metalness: 0.65,
      roughness: 0.32,
      emissive: '#946321',
      emissiveIntensity: 0.45,
    });

    // Two subtle glowing brass anchor rings on both rims of the broken chasm
    for (const az of [3.75, -3.75]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.055, 10, 28), brass);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, this.plateauY + 0.04, az);
      this.addSolidMesh(ring, false);
      this.anchorRings.push(ring);
    }
  }

  private buildRestingRuler(): void {
    const group = new THREE.Group();
    group.position.set(-2.35, this.plateauY + 0.12, 6.1);
    group.rotation.y = 0.48;
    this.root.add(group);

    const woodMat = new THREE.MeshStandardMaterial({ color: '#c48947', roughness: 0.68 });
    const markMat = new THREE.MeshStandardMaterial({ color: '#3b2412', roughness: 0.85 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 0.62), woodMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    for (let i = -6; i <= 6; i++) {
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.02, i % 2 === 0 ? 0.24 : 0.14),
        markMat
      );
      tick.position.set(i * 0.23, 0.055, -0.18);
      group.add(tick);
    }

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.035, 8, 32),
      new THREE.MeshStandardMaterial({
        color: '#ffd782',
        emissive: '#ffba49',
        emissiveIntensity: 1.9,
        transparent: true,
        opacity: 0.85,
      })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(-2.35, this.plateauY + 0.06, 6.1);
    this.root.add(halo);

    this.restingRuler = group;
    this.restingRulerHalo = halo;
  }

  private buildPlacementPreview(): void {
    this.previewGroup = new THREE.Group();
    this.previewGroup.visible = false;
    this.root.add(this.previewGroup);

    const mat = new THREE.MeshStandardMaterial({
      color: '#6ce3a5',
      emissive: '#47c985',
      emissiveIntensity: 1.25,
      transparent: true,
      opacity: 0.52,
      roughness: 0.3,
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.18, 9.1), mat);
    board.userData.noCollide = true;
    this.previewGroup.add(board);
    this.previewBoard = board;
  }

  private buildTownPlazaDetails(): void {
    const postMat = new THREE.MeshStandardMaterial({ color: '#453429', metalness: 0.4, roughness: 0.6 });
    const lanternPositions: [number, number][] = [
      [-3.1, -5.8],
      [3.1, -5.8],
      [-4.2, -9.8],
      [4.2, -9.8],
    ];

    for (const [lx, lz] of lanternPositions) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 1.9, 8), postMat);
      pole.position.set(lx, this.plateauY + 0.95, lz);
      this.addSolidMesh(pole, false);

      const globeMat = new THREE.MeshStandardMaterial({
        color: '#ffe5b0',
        emissive: '#ffaf42',
        emissiveIntensity: 0.15,
        roughness: 0.25,
      });
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), globeMat);
      globe.position.set(lx, this.plateauY + 1.98, lz);
      this.addSolidMesh(globe, false);
      this.townLanternGlobes.push(globeMat);

      const light = new THREE.PointLight('#ffbd63', 0, 7.5, 1.6);
      light.position.set(lx, this.plateauY + 2.05, lz);
      this.root.add(light);
      this.townLanternLights.push(light);
    }

    // Little handcrafted paper windmill in the plaza that spins once the town awakens
    const millPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.2, 8), postMat);
    millPost.position.set(-4.8, this.plateauY + 1.1, -7.2);
    this.addSolidMesh(millPost, false);

    const blades = new THREE.Group();
    blades.position.set(-4.8, this.plateauY + 2.15, -7.08);
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#f2e0c2', roughness: 0.85, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.02), bladeMat);
      fin.position.y = 0.28;
      const pivot = new THREE.Group();
      pivot.rotation.z = (i * Math.PI) / 2;
      pivot.add(fin);
      blades.add(pivot);
    }
    this.root.add(blades);
    this.windmillBlades = blades;

    // Glowing Miniature Map Keepsake pedestal in plaza center (visible after arrival)
    const keepsakeGroup = new THREE.Group();
    keepsakeGroup.position.set(0, this.plateauY + 0.9, -7.5);
    const scroll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.52, 14),
      new THREE.MeshStandardMaterial({
        color: '#ffebc2',
        emissive: '#f5b349',
        emissiveIntensity: 1.8,
        roughness: 0.3,
      })
    );
    scroll.rotation.z = Math.PI / 2;
    keepsakeGroup.add(scroll);
    keepsakeGroup.visible = this.townArrivalTriggered;
    this.root.add(keepsakeGroup);
    this.keepsakeVisual = keepsakeGroup;
  }

  private async safeInstantiateGlb(
    id: keyof typeof DESK_GLB_BY_ID,
    options: Parameters<WorldContext['assetLoader']['instantiateGLB']>[1]
  ) {
    const spec = DESK_GLB_BY_ID[id];
    try {
      const loaded = await this.ctx.assetLoader.instantiateGLB(spec.url, options);
      this.ctx.registerLoadedGlb(spec.filename);
      return loaded;
    } catch (err) {
      console.warn(`[DeskWorld] Failed to load ${spec.filename}, using procedural fallback:`, err);
      return null;
    }
  }

  private buildFallbackRulerBridge(): THREE.Group {
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#c48947', roughness: 0.68 });
    const mark = new THREE.MeshStandardMaterial({ color: '#3b2412', roughness: 0.85 });
    const iron = new THREE.MeshStandardMaterial({ color: '#453e38', metalness: 0.6, roughness: 0.45 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 9.2), wood);
    deck.position.y = -0.08;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    for (let i = -18; i <= 18; i++) {
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(i % 5 === 0 ? 0.36 : 0.2, 0.02, 0.04),
        mark
      );
      tick.position.set(-0.52, 0.01, i * 0.24);
      group.add(tick);
    }

    for (const pz of [-3.6, 3.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.32), iron);
      post.position.set(0, -0.22, pz);
      group.add(post);
    }
    return group;
  }

  private buildFallbackTownBuildings(): void {
    const teal = new THREE.MeshStandardMaterial({ color: '#315c59', roughness: 0.78 });
    const roof = new THREE.MeshStandardMaterial({ color: '#874d4d', roughness: 0.82 });
    const winMat = new THREE.MeshStandardMaterial({
      name: 'MAT_window_glow_fallback',
      color: '#ffd994',
      emissive: '#ffba52',
      emissiveIntensity: 0.18,
    });
    this.townWindowMaterials.push(winMat);

    const houses: [number, number, number, number, number][] = [
      [-5.5, -13.5, 4.2, 3.4, 3.0],
      [0.0, -15.5, 5.2, 4.4, 3.4],
      [5.8, -13.5, 4.0, 3.2, 2.8],
    ];
    for (const [hx, hz, hw, hh, hd] of houses) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), teal);
      body.position.set(hx, this.plateauY + hh * 0.5, hz);
      this.addSolidMesh(body, true);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(hw * 0.72, 1.5, 4), roof);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(hx, this.plateauY + hh + 0.75, hz);
      this.addSolidMesh(cap, false);

      const win = new THREE.Mesh(new THREE.PlaneGeometry(hw * 0.45, hh * 0.32), winMat);
      win.position.set(hx, this.plateauY + hh * 0.55, hz + hd * 0.5 + 0.02);
      this.addSolidMesh(win, false);
    }
  }

  private async loadCuratedGlbAssets(): Promise<void> {
    const [bridge, shopfront, townRow, deskLamp, cupHarbor, groundPaper] = await Promise.all([
      this.safeInstantiateGlb('ruler-bridge', {
        cloneMaterials: true,
        alignBottomToZero: true,
        targetScale: 1.15,
      }),
      this.safeInstantiateGlb('shopfront', {
        cloneMaterials: true,
        alignBottomToZero: true,
        targetScale: 1.0,
      }),
      this.safeInstantiateGlb('town-row', {
        cloneMaterials: true,
        alignBottomToZero: true,
        targetScale: 0.92,
      }),
      this.safeInstantiateGlb('desk-lamp', {
        cloneMaterials: true,
        alignBottomToZero: true,
        targetScale: 3.9,
      }),
      this.safeInstantiateGlb('cup-harbor', {
        cloneMaterials: true,
        alignBottomToZero: true,
        targetScale: 1.35,
      }),
      this.safeInstantiateGlb('ground-paper', {
        cloneMaterials: false,
        alignBottomToZero: true,
        targetScale: 1.6,
      }),
    ]);

    // 1. Ground paper in the desk canyon floor
    if (groundPaper) {
      groundPaper.root.position.set(0, 0.01, -2);
      this.root.add(groundPaper.root);
    }

    // 2. Core Ruler Bridge GLB (or seamless fallback if GLB fetch blocked)
    if (bridge) {
      bridge.root.rotation.y = Math.PI / 2;
      bridge.root.position.set(0, 0, 0);
      bridge.root.updateMatrixWorld(true);
      const bridgeBox = new THREE.Box3().setFromObject(bridge.root);
      this.bridgeTargetY = this.plateauY + 0.03 - bridgeBox.max.y;
      bridge.root.position.y = this.bridgeTargetY;
      bridge.root.visible = false;
      this.root.add(bridge.root);
      this.placedBridgeGlb = bridge.root;
    } else {
      const fallback = this.buildFallbackRulerBridge();
      this.bridgeTargetY = this.plateauY + 0.03;
      fallback.position.set(0, this.bridgeTargetY, 0);
      fallback.visible = false;
      this.root.add(fallback);
      this.placedBridgeGlb = fallback;
    }

    // 3. Shopfront GLB right at Pencil-Case Town entrance plaza
    if (shopfront) {
      shopfront.root.position.set(-2.4, this.plateauY, -11.4);
      shopfront.root.rotation.y = 0.14;
      this.root.add(shopfront.root);
      this.staticColliders.push(shopfront.root);
      this.collectWindowGlowMaterials(shopfront.root);
    }

    // 4. Town Row GLB forming the rich Pencil-Case Town skyline behind the plaza
    if (townRow) {
      townRow.root.position.set(0.4, this.plateauY, -17.2);
      this.root.add(townRow.root);
      this.staticColliders.push(townRow.root);
      this.collectWindowGlowMaterials(townRow.root);
    }

    if (!shopfront && !townRow) {
      this.buildFallbackTownBuildings();
    }

    // 5. Towering Desk Lamp GLB illuminating the whole world like a miniature sun
    if (deskLamp) {
      deskLamp.root.position.set(-14.2, 0, -9.5);
      deskLamp.root.rotation.y = -0.58;
      this.root.add(deskLamp.root);
      deskLamp.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          if (o.material.name.includes('bulb_glow')) {
            o.material.emissive.set('#ffd27a');
            o.material.emissiveIntensity = 2.8;
          }
        }
      });
    }

    const lampSpot = new THREE.PointLight('#ffca78', 18, 38, 1.35);
    lampSpot.position.set(-9.5, 11.2, -6.5);
    this.root.add(lampSpot);

    // 6. Ceramic Cup Harbor GLB as a distant picturesque landmark on the right desk horizon
    if (cupHarbor) {
      cupHarbor.root.position.set(17.5, 0, -13.5);
      cupHarbor.root.rotation.y = -0.72;
      this.root.add(cupHarbor.root);
      cupHarbor.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          if (o.material.name.includes('window')) {
            o.material.emissive.set('#ffba5e');
            o.material.emissiveIntensity = 1.4;
          }
        }
      });
    }

    // 7. Tripo Hero Assets amplifying miniature fairytale craft alongside the 7 curated Desk GLBs
    await Promise.all([
      tryPlaceHeroGLB(this.ctx, this.root, 'deskPencilCaseShell', {
        position: [0, this.plateauY - 0.52, -18.2],
        rotationY: 0,
        scale: [1.55, 1.18, 1.05],
        fallbackToHide: this.fallbackCaseRim ?? undefined,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'deskAntiqueBookStack', {
        position: [-9.8, 0, 8.4],
        rotationY: 0.48,
        scale: 1.15,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'deskAntiqueBookStack', {
        position: [12.4, 0, -4.6],
        rotationY: -1.15,
        scale: 1.25,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
        position: [-4.2, this.plateauY, 12.6],
        rotationY: 0.4,
        scale: 0.92,
        fallbackToHide: this.fallbackSignpostMeshes,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationBrassLanternPost', {
        position: [5.2, this.plateauY, -7.2],
        rotationY: -0.6,
        scale: 0.92,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'stationLuggageCluster', {
        position: [-5.3, this.plateauY, 11.4],
        rotationY: 0.55,
        scale: 0.72,
      }),
      tryPlaceHeroGLB(this.ctx, this.root, 'heroOrangeCat', {
        position: [-3.1, this.plateauY, 11.9],
        rotationY: 2.6,
        scale: 1.0,
      }),
    ]);
  }

  private collectWindowGlowMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial && m.name.toLowerCase().includes('window')) {
          m.emissive.set('#ffba52');
          this.townWindowMaterials.push(m);
        }
      }
    });
  }

  private applyTownGlow(t: number): void {
    for (const mat of this.townWindowMaterials) {
      mat.emissiveIntensity = THREE.MathUtils.lerp(0.18, 2.25, t);
    }
    for (const light of this.townLanternLights) {
      light.intensity = THREE.MathUtils.lerp(0.2, 3.2, t);
    }
    for (const globe of this.townLanternGlobes) {
      globe.emissiveIntensity = THREE.MathUtils.lerp(0.15, 2.3, t);
    }
  }

  private rebuildAllColliders(): void {
    const list = [...this.staticColliders];
    if (this.bridgeCollidable && this.placedBridgeGlb) {
      list.push(this.placedBridgeGlb);
    }
    this.ctx.controller.rebuildColliders(list);
  }

  private registerInteractions(): void {
    const flags = this.ctx.journey.getSnapshot().flags;

    // 1. Resting Ruler -> Enter Planning/Previewing Mode
    this.ctx.interactions.register({
      id: 'desk-ruler-inspect',
      label: '整理木尺 · 搭起书谷通路',
      hint: '进入俯视摆放预览，寻找稳固支点',
      position: new THREE.Vector3(-2.35, this.plateauY + 0.5, 6.1),
      radius: 2.7,
      active: !flags.deskBridgePlaced,
      onInteract: () => this.enterPlacementMode(),
    });

    // 2. Side Observation Terrace -> Hidden Narrative Note ("Former Mapmaker")
    this.ctx.interactions.register({
      id: 'desk-mapmaker-note',
      label: '阅读留下的旧便签',
      hint: '折在书脊高台边缘的手写字迹',
      position: new THREE.Vector3(7.5, 3.55, 5.1),
      radius: 2.2,
      active: true,
      onInteract: () => {
        this.ctx.audio.playInteract();
        this.ctx.journey.setFlag('deskNoteRead', true);
        this.ctx.openNarrativeNote({
          title: '旧地图主人的便签',
          lines: [
            '「两本厚书之间裂开了一道峡谷，但我量过——那把旧木尺刚好够长。」',
            '「如果有一天还有旅人坐着列车来到这里，希望铅笔盒小镇的灯火依然暖着。」',
          ],
          signature: '—— 曾经画下第一条路线的人',
        });
      },
    });

    // 3. Return to Sky Train (Arrival Signpost)
    this.ctx.interactions.register({
      id: 'desk-return-near',
      label: '返回天空列车',
      hint: '回到温暖车厢查看旅程地图',
      position: new THREE.Vector3(-4.2, this.plateauY + 0.8, 12.6),
      radius: 2.5,
      active: true,
      onInteract: () => this.ctx.requestWorldChange('train'),
    });

    // 4. Return to Sky Train (Town Plaza Signpost)
    this.ctx.interactions.register({
      id: 'desk-return-town',
      label: '从铅笔盒小镇返回列车',
      hint: '带着新记录的路线继续旅程',
      position: new THREE.Vector3(5.2, this.plateauY + 0.8, -7.2),
      radius: 2.6,
      active: true,
      onInteract: () => this.ctx.requestWorldChange('train'),
    });
  }

  private enterPlacementMode(): void {
    this.ctx.audio.playInteract();
    this.previewGroup.visible = true;
    this.selectedSlotIndex = 1;
    this.syncPreviewVisual();

    // Smoothly elevate camera into an Oblique Planning View overlooking the chasm & town
    this.ctx.setCameraOverride({
      position: new THREE.Vector3(7.8, 10.4, 8.6),
      target: new THREE.Vector3(0, 2.0, -1.2),
      fov: 46,
      lerpSpeed: 5.5,
    });

    this.pushPlacementUI();
  }

  private syncPreviewVisual(): void {
    const slot = this.placementSlots[this.selectedSlotIndex];
    if (!slot || !this.previewBoard) return;
    this.previewGroup.position.copy(slot.pos);
    this.previewGroup.rotation.y = slot.rotY;
    this.previewBoard.scale.set(1, 1, slot.scaleZ);

    const mat = this.previewBoard.material as THREE.MeshStandardMaterial;
    if (slot.valid) {
      mat.color.set('#6de6a8');
      mat.emissive.set('#44c982');
    } else {
      mat.color.set('#e86b6b');
      mat.emissive.set('#cc3b3b');
    }
  }

  private pushPlacementUI(): void {
    this.ctx.setPlacementUI({
      active: true,
      title: '整理摆放 · 木尺桥',
      instruction: '选择一个书谷支点预览摆放效果，确认合法支点后落桥。',
      slots: this.placementSlots.map(({ id, label, valid, reason }) => ({
        id,
        label,
        valid,
        reason,
      })),
      selectedIndex: this.selectedSlotIndex,
      onSelect: (idx: number) => {
        this.selectedSlotIndex = idx;
        this.syncPreviewVisual();
        this.ctx.audio.playInteract();
        this.pushPlacementUI();
      },
      onConfirm: () => this.confirmPlacement(),
      onCancel: () => this.exitPlacementMode(),
    });
  }

  private confirmPlacement(): void {
    const slot = this.placementSlots[this.selectedSlotIndex];
    if (!slot.valid) {
      this.ctx.audio.playPlaceInvalid();
      this.ctx.showToast(slot.reason ?? '该支点无法稳固搭桥，请切换其他支点。', 'info');
      return;
    }

    this.exitPlacementMode();
    this.ctx.audio.playPlaceSuccess();

    if (this.restingRuler) this.restingRuler.visible = false;
    if (this.restingRulerHalo) this.restingRulerHalo.visible = false;

    if (this.placedBridgeGlb) {
      this.placedBridgeGlb.visible = true;
      this.placedBridgeGlb.position.y = this.bridgeTargetY + 1.6;
      this.bridgeDropProgress = 0;
      this.bridgeCollidable = true;
    }

    this.ctx.interactions.unregister('desk-ruler-inspect');
    this.rebuildAllColliders();
    this.ctx.journey.setFlag('deskBridgePlaced', true);
    this.ctx.showToast('木尺桥已稳固落位！亲自走过书谷前往铅笔盒小镇吧。', 'warm');
  }

  private exitPlacementMode(): void {
    this.previewGroup.visible = false;
    this.ctx.setCameraOverride(null);
    this.ctx.setPlacementUI(null);
  }

  update(dt: number, elapsed: number): void {
    this.motes?.update(elapsed);

    // Gentle pulse on resting ruler halo & fulcrum rings
    if (this.restingRulerHalo && this.restingRulerHalo.visible) {
      const s = 1 + Math.sin(elapsed * 2.8) * 0.06;
      this.restingRulerHalo.scale.set(s, s, 1);
    }
    for (const ring of this.anchorRings) {
      ring.visible = !this.bridgeCollidable;
      const mat = ring.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.45 + Math.sin(elapsed * 3.1) * 0.25;
    }

    // Smoothly settle the real GLB ruler bridge into its flush final Y position
    if (this.placedBridgeGlb && this.bridgeDropProgress < 1) {
      this.bridgeDropProgress = Math.min(1, this.bridgeDropProgress + dt * 2.6);
      const ease = 1 - Math.pow(1 - this.bridgeDropProgress, 3);
      this.placedBridgeGlb.position.y = THREE.MathUtils.lerp(
        this.bridgeTargetY + 1.6,
        this.bridgeTargetY,
        ease
      );
      if (this.bridgeDropProgress >= 1) {
        this.placedBridgeGlb.position.y = this.bridgeTargetY;
        this.rebuildAllColliders();
      }
    }

    // Detect player physically crossing the bridge & arriving at Pencil-Case Town!
    const playerPos = this.ctx.controller.position;
    if (
      !this.townArrivalTriggered &&
      this.bridgeCollidable &&
      playerPos.z < -4.6 &&
      playerPos.y > this.plateauY - 0.5
    ) {
      this.townArrivalTriggered = true;
      if (this.keepsakeVisual) this.keepsakeVisual.visible = true;
      this.ctx.audio.playKeepsake();
      this.ctx.journey.setFlag('deskTownLit', true);
      this.ctx.showToast(
        '铅笔盒小镇的暖窗为你亮起！已记录「第一条道路」，获得纪念物：微缩手绘地图卷。',
        'keepsake'
      );
    }

    // Animate town warm windows & lanterns smoothly lighting up
    if (this.townArrivalTriggered && this.townGlowProgress < 1) {
      this.townGlowProgress = Math.min(1, this.townGlowProgress + dt * 0.85);
      this.applyTownGlow(this.townGlowProgress);
    }

    if (this.windmillBlades) {
      const spin = this.townArrivalTriggered ? 1.5 : 0.25;
      this.windmillBlades.rotation.z -= dt * spin;
    }

    if (this.keepsakeVisual && this.keepsakeVisual.visible) {
      this.keepsakeVisual.rotation.y = elapsed * 0.9;
      this.keepsakeVisual.position.y = this.plateauY + 0.92 + Math.sin(elapsed * 2.2) * 0.08;
    }
  }

  unmount(): void {
    this.ctx.setPlacementUI(null);
    this.ctx.setCameraOverride(null);
  }
}

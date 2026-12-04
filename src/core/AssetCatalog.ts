export interface DeskGlbAssetSpec {
  id:
    | 'ruler-bridge'
    | 'town-row'
    | 'shopfront'
    | 'desk-lamp'
    | 'cup-harbor'
    | 'ground-paper'
    | 'case3-reference';
  filename: string;
  url: string;
  sha256Prefix: string;
  expectedTriangles: number;
  expectedSizeXYZ: [number, number, number];
  hasEmbeddedTexture: boolean;
  role: string;
}

export const DESK_WORLD_GLB_ASSETS: DeskGlbAssetSpec[] = [
  {
    id: 'ruler-bridge',
    filename: 'ruler-bridge-full-v01.glb',
    url: './assets/desk-world/ruler-bridge-full-v01.glb',
    sha256Prefix: '183a2133',
    expectedTriangles: 2824,
    expectedSizeXYZ: [8.0, 1.08, 1.245],
    hasEmbeddedTexture: true,
    role: '核心谜题资产：带 PNG 刻度数字与支点的完整木尺桥',
  },
  {
    id: 'town-row',
    filename: 'town-row-v02.glb',
    url: './assets/desk-world/town-row-v02.glb',
    sha256Prefix: 'f4359aed',
    expectedTriangles: 29656,
    expectedSizeXYZ: [24.13, 5.0, 3.592],
    hasEmbeddedTexture: false,
    role: '铅笔盒小镇主街区建筑群',
  },
  {
    id: 'shopfront',
    filename: 'shopfront-v02.glb',
    url: './assets/desk-world/shopfront-v02.glb',
    sha256Prefix: '58e007b4',
    expectedTriangles: 4500,
    expectedSizeXYZ: [5.4344, 2.6, 2.13],
    hasEmbeddedTexture: false,
    role: '铅笔盒小镇近景单体布棚小店',
  },
  {
    id: 'desk-lamp',
    filename: 'desk-lamp-v01.glb',
    url: './assets/desk-world/desk-lamp-v01.glb',
    sha256Prefix: '1310be56',
    expectedTriangles: 2904,
    expectedSizeXYZ: [2.065, 3.3521, 1.5],
    hasEmbeddedTexture: false,
    role: '书桌暖金台灯主光源地标',
  },
  {
    id: 'cup-harbor',
    filename: 'cup-harbor-v03.glb',
    url: './assets/desk-world/cup-harbor-v03.glb',
    sha256Prefix: '8dafed0f',
    expectedTriangles: 8710,
    expectedSizeXYZ: [9.1651, 3.85, 4.6424],
    hasEmbeddedTexture: true,
    role: '远景地标：陶瓷杯岸港口',
  },
  {
    id: 'ground-paper',
    filename: 'ground-paper-v01.glb',
    url: './assets/desk-world/ground-paper-v01.glb',
    sha256Prefix: 'cd9c566c',
    expectedTriangles: 44,
    expectedSizeXYZ: [12.0, 0.06, 8.0],
    hasEmbeddedTexture: false,
    role: '书桌暖纸面底板参考资产',
  },
  {
    id: 'case3-reference',
    filename: 'case3-assembly-reference-v02.glb',
    url: './assets/desk-world/case3-assembly-reference-v02.glb',
    sha256Prefix: '5b37c251',
    expectedTriangles: 13804,
    expectedSizeXYZ: [12.0, 4.0321, 8.0],
    hasEmbeddedTexture: false,
    role: '场景构图组合参考模型',
  },
];

export const DESK_GLB_BY_ID = Object.fromEntries(
  DESK_WORLD_GLB_ASSETS.map((a) => [a.id, a])
) as Record<DeskGlbAssetSpec['id'], DeskGlbAssetSpec>;

/**
 * Hero GLB replacement slots (12 P0 Core + 4 P1 Bonus):
 * Run `bash scripts/ingest_hero_glb.sh <raw.glb> <slot-id> <target-size>` and set its URL here
 * to hot-swap any placeholder with Tripo Studio + Blender processed GLBs.
 */
export interface HeroSlotRegistry {
  // P0 Core (12)
  heroTraveler: string | null;
  heroOrangeCat: string | null;
  skyLocomotive: string | null;
  skyPassengerCar: string | null;
  trainVelvetBooth: string | null;
  trainRelicCabinet: string | null;
  deskPencilCaseShell: string | null;
  deskAntiqueBookStack: string | null;
  gardenGlassConservatory: string | null;
  gardenGiantLily: string | null;
  gardenFloatingIsland: string | null;
  terminusClocktowerArch: string | null;
  // P1 Bonus (4)
  stationLuggageCluster: string | null;
  stationBrassLanternPost: string | null;
  gardenWisteriaGazebo: string | null;
  terminusBenchSignpost: string | null;
}

export const HERO_GLB_SLOTS: HeroSlotRegistry = {
  heroTraveler: './assets/hero/01-hero-traveler-rigged.glb',
  heroOrangeCat: './assets/hero/02-hero-orange-cat.glb',
  skyLocomotive: './assets/hero/03-sky-locomotive.glb',
  skyPassengerCar: './assets/hero/04-sky-passenger-car.glb',
  trainVelvetBooth: './assets/hero/05-train-velvet-booth.glb',
  trainRelicCabinet: './assets/hero/06-train-relic-cabinet.glb',
  deskPencilCaseShell: './assets/hero/07-desk-pencil-case-shell.glb',
  deskAntiqueBookStack: './assets/hero/08-desk-antique-book-stack.glb',
  gardenGlassConservatory: './assets/hero/09-garden-glass-conservatory.glb',
  gardenGiantLily: './assets/hero/10-garden-giant-lily.glb',
  gardenFloatingIsland: './assets/hero/11-garden-floating-island.glb',
  terminusClocktowerArch: './assets/hero/12-terminus-clocktower-arch.glb',
  stationLuggageCluster: './assets/hero/13-station-luggage-cluster.glb',
  stationBrassLanternPost: './assets/hero/14-station-brass-lantern-post.glb',
  gardenWisteriaGazebo: './assets/hero/15-garden-wisteria-gazebo.glb',
  terminusBenchSignpost: './assets/hero/16-terminus-bench-signpost.glb',
};

export const SKYBOX_PANORAMAS = {
  train: './assets/skyboxes/train-golden-clouds.jpg',
  desk: './assets/skyboxes/desk-warm-study.jpg',
  garden: './assets/skyboxes/garden-pastel-sky.jpg',
  terminus: './assets/skyboxes/terminus-twilight-sea.jpg',
} as const;

export const TRAIN_JOURNEY_MAP_TEXTURE_URL = './assets/textures/train-journey-map.jpg';

/**
 * Returns active GLB URLs for a given world so the engine can silently lazy-preload
 * the next station during train transit without stalling initial page load.
 */
export function getPreloadGlbsForWorld(worldId: 'train' | 'desk' | 'garden' | 'terminus'): string[] {
  const urls: (string | null | undefined)[] = [];
  if (worldId === 'train') {
    urls.push(
      HERO_GLB_SLOTS.heroTraveler,
      HERO_GLB_SLOTS.heroOrangeCat,
      HERO_GLB_SLOTS.skyLocomotive,
      HERO_GLB_SLOTS.skyPassengerCar,
      HERO_GLB_SLOTS.trainVelvetBooth,
      HERO_GLB_SLOTS.trainRelicCabinet,
      HERO_GLB_SLOTS.stationLuggageCluster,
      HERO_GLB_SLOTS.stationBrassLanternPost
    );
  } else if (worldId === 'desk') {
    urls.push(
      ...DESK_WORLD_GLB_ASSETS.map((a) => a.url),
      HERO_GLB_SLOTS.deskPencilCaseShell,
      HERO_GLB_SLOTS.deskAntiqueBookStack
    );
  } else if (worldId === 'garden') {
    urls.push(
      HERO_GLB_SLOTS.gardenGlassConservatory,
      HERO_GLB_SLOTS.gardenGiantLily,
      HERO_GLB_SLOTS.gardenFloatingIsland,
      HERO_GLB_SLOTS.gardenWisteriaGazebo
    );
  } else if (worldId === 'terminus') {
    urls.push(
      HERO_GLB_SLOTS.skyLocomotive,
      HERO_GLB_SLOTS.skyPassengerCar,
      HERO_GLB_SLOTS.terminusClocktowerArch,
      HERO_GLB_SLOTS.terminusBenchSignpost,
      HERO_GLB_SLOTS.stationBrassLanternPost
    );
  }
  return Array.from(new Set(urls.filter((u): u is string => Boolean(u))));
}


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
 * Hero GLB replacement slots:
 * Put a Tripo/Blender GLB file under public/assets/hero/ and set its URL here
 * to seamlessly swap any procedural placeholder without modifying gameplay code.
 */
export interface HeroSlotRegistry {
  playerAvatar: string | null;
  trainExterior: string | null;
  gardenGreenhouse: string | null;
  gardenGiantFlower: string | null;
  terminusClocktower: string | null;
}

export const HERO_GLB_SLOTS: HeroSlotRegistry = {
  playerAvatar: null,
  trainExterior: null,
  gardenGreenhouse: null,
  gardenGiantFlower: null,
  terminusClocktower: null,
};

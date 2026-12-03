import * as THREE from 'three';

export type WorldId = 'train' | 'desk' | 'garden' | 'terminus';

export type KeepsakeId = 'desk-map' | 'garden-seed' | 'terminus-ticket';

export interface WorldMeta {
  id: WorldId;
  chapter: string;
  title: string;
  subtitle: string;
  accent: string;
  description: string;
}

export const WORLD_CATALOG: Record<WorldId, WorldMeta> = {
  train: {
    id: 'train',
    chapter: 'HUB',
    title: '天空列车',
    subtitle: '穿越云隙的旅途车厢',
    accent: '#e6a84f',
    description: '一节亮着暖灯的古老车厢，窗外是无尽云海，车内记录着你走过的每一站。',
  },
  desk: {
    id: 'desk',
    chapter: '第一站',
    title: '书桌站《桌面以下》',
    subtitle: '尺度 · 日常物件与微缩文明',
    accent: '#d99b52',
    description: '巨大书本构成峡谷，木尺跨越断崖，深青绿色的铅笔盒里藏着温暖的微缩小镇。',
  },
  garden: {
    id: 'garden',
    chapter: '第二站',
    title: '失重花园',
    subtitle: '方向 · 悬浮根系与倒悬温室',
    accent: '#7cd4b8',
    description: '岛屿悬浮在柔光之中，道路沿着根系与倒悬玻璃温室的屋顶悄然延展。',
  },
  terminus: {
    id: 'terminus',
    chapter: '最终站',
    title: '云海尽头',
    subtitle: '距离 · 铁路尽头与漫长回望',
    accent: '#f0b879',
    description: '铁轨在此缓缓没入金色云海，所有途经的世界都在远方天际轻轻闪烁。',
  },
};

export interface Interactable {
  id: string;
  label: string;
  hint?: string;
  position: THREE.Vector3;
  radius: number;
  active: boolean;
  onInteract: () => void;
}

export interface CameraOverride {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov?: number;
  lerpSpeed?: number;
}

export interface PlacementSlotInfo {
  id: string;
  label: string;
  valid: boolean;
  reason?: string;
}

export interface PlacementUIState {
  active: boolean;
  title: string;
  instruction: string;
  slots: PlacementSlotInfo[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export interface NarrativeNote {
  title: string;
  lines: string[];
  signature?: string;
}

export interface SpawnPoint {
  position: THREE.Vector3;
  yaw: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'warm' | 'info' | 'keepsake';
}

export interface WorldRuntimeStats {
  worldId: WorldId;
  meshCount: number;
  loadedGlbs: string[];
  playerPosition: [number, number, number];
}

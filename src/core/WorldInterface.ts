import * as THREE from 'three';
import { AssetLoader } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { JourneyStateStore } from './JourneyState';
import { ThirdPersonController } from '../gameplay/ThirdPersonController';
import { CameraRig } from '../gameplay/CameraRig';
import { InteractionSystem } from '../gameplay/InteractionSystem';
import {
  CameraOverride,
  NarrativeNote,
  PlacementUIState,
  SpawnPoint,
  WorldId,
} from './types';

export interface WorldContext {
  scene: THREE.Scene;
  assetLoader: AssetLoader;
  audio: AudioManager;
  journey: JourneyStateStore;
  controller: ThirdPersonController;
  cameraRig: CameraRig;
  interactions: InteractionSystem;
  registerLoadedGlb: (name: string) => void;
  showToast: (text: string, tone?: 'warm' | 'info' | 'keepsake') => void;
  setPlacementUI: (state: PlacementUIState | null) => void;
  openNarrativeNote: (note: NarrativeNote | null) => void;
  openJourneyMap: () => void;
  requestWorldChange: (target: WorldId) => void;
  setCameraOverride: (override: CameraOverride | null) => void;
}

export interface GameWorld {
  readonly id: WorldId;
  mount(ctx: WorldContext): Promise<SpawnPoint>;
  update(dt: number, elapsed: number): void;
  unmount(): void;
}

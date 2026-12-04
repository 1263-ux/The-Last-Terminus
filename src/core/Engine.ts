import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AssetLoader } from './AssetLoader';
import {
  HERO_GLB_SLOTS,
  SKYBOX_PANORAMAS,
  getPreloadGlbsForWorld,
} from './AssetCatalog';
import { AudioManager } from './AudioManager';
import { JourneyStateStore } from './JourneyState';
import { GameWorld, WorldContext } from './WorldInterface';
import {
  CameraOverride,
  Interactable,
  NarrativeNote,
  PlacementUIState,
  WORLD_CATALOG,
  WorldId,
  WorldRuntimeStats,
} from './types';
import { ControllerInput, ThirdPersonController } from '../gameplay/ThirdPersonController';
import { CameraRig } from '../gameplay/CameraRig';
import { InteractionSystem } from '../gameplay/InteractionSystem';

export interface EngineCallbacks {
  onInteractableChange: (item: Interactable | null) => void;
  onToast: (text: string, tone?: 'warm' | 'info' | 'keepsake') => void;
  onPlacementUIChange: (state: PlacementUIState | null) => void;
  onNarrativeNoteChange: (note: NarrativeNote | null) => void;
  onOpenJourneyMap: () => void;
  onTogglePhotoMode?: () => void;
  onStatsChange?: (stats: WorldRuntimeStats) => void;
}

export class GameEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly composer: EffectComposer;
  readonly assetLoader = new AssetLoader();
  readonly audio = new AudioManager();
  readonly journey: JourneyStateStore;
  readonly controller: ThirdPersonController;
  readonly cameraRig: CameraRig;
  readonly interactions = new InteractionSystem();

  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private worldFactories = new Map<WorldId, () => GameWorld>();
  private activeWorld: GameWorld | null = null;
  private loadedGlbs = new Set<string>();
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private statsAccum = 0;
  private switching = false;
  private disposed = false;
  private paused = false;
  private openingCameraReleased = false;
  private heroAvatarLoaded = false;

  private input: ControllerInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
  };

  private inputBlockedByModal = false;

  constructor(container: HTMLElement, journey: JourneyStateStore, callbacks: EngineCallbacks) {
    this.container = container;
    this.journey = journey;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // Warm studio IBL so brass, glass, ceramic, and wood PBR materials reflect light richly
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environmentIntensity = 0.62;
    envScene.dispose();
    pmrem.dispose();

    this.assetLoader.setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.cameraRig = new CameraRig(width / height);
    this.cameraRig.attach(this.renderer.domElement);

    this.controller = new ThirdPersonController(this.audio);
    this.interactions.setListener(callbacks.onInteractableChange);

    // Hot-swap rigged Hero Traveler GLB automatically if registered in AssetCatalog
    if (HERO_GLB_SLOTS.heroTraveler) {
      const heroUrl = HERO_GLB_SLOTS.heroTraveler;
      void this.controller.avatar
        .attachHeroGLB(this.assetLoader, heroUrl)
        .then((ok) => {
          this.heroAvatarLoaded = ok;
          if (ok) {
            this.loadedGlbs.add(heroUrl.split('/').pop() ?? 'hero-traveler.glb');
          }
        });
    }

    // Post-processing: crisp render + gentle warm bloom for lamps & glowing windows
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.cameraRig.camera);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.55, 0.88);
    const outputPass = new OutputPass();
    this.composer.addPass(renderPass);
    this.composer.addPass(bloomPass);
    this.composer.addPass(outputPass);

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  registerWorld(id: WorldId, factory: () => GameWorld): void {
    this.worldFactories.set(id, factory);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  renderSingleFrame(): void {
    this.cameraRig.update(0.016, this.controller.position);
    this.composer.render();
  }

  setModalBlocked(blocked: boolean): void {
    this.inputBlockedByModal = blocked;
    this.controller.setEnabled(!blocked && this.journey.getSnapshot().started);
    if (blocked) {
      this.clearMovementKeys();
    }
  }

  start(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);

      if (this.paused || document.hidden) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      const started = this.journey.getSnapshot().started;
      this.controller.setEnabled(started && !this.inputBlockedByModal && !this.switching);

      // Live opening diorama shot: gently drift camera framing the Sky Train interior & clouds
      // before the player clicks "Board Train", then smoothly release straight behind the player
      if (!started && this.activeWorld?.id === 'train' && !this.switching) {
        const driftX = Math.sin(this.elapsed * 0.22) * 0.36;
        const driftY = Math.cos(this.elapsed * 0.3) * 0.1;
        this.cameraRig.setOverride({
          position: new THREE.Vector3(0.55 + driftX, 1.92 + driftY, 4.45),
          target: new THREE.Vector3(-0.22, 1.32, -2.2),
          fov: 50,
          lerpSpeed: 2.2,
        });
        this.openingCameraReleased = false;
      } else if (started && !this.openingCameraReleased) {
        this.cameraRig.setOverride(null);
        this.openingCameraReleased = true;
      }

      if (this.activeWorld) {
        this.controller.update(dt, this.input, this.cameraRig.getYaw(), this.elapsed);
        this.activeWorld.update(dt, this.elapsed);
        this.interactions.update(this.controller.position);
      }

      this.cameraRig.update(dt, this.controller.position);
      this.composer.render();

      this.statsAccum += dt;
      if (this.statsAccum > 0.4 && this.activeWorld && this.callbacks.onStatsChange) {
        this.statsAccum = 0;
        let meshCount = 0;
        this.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) meshCount++;
        });
        const p = this.controller.position;
        this.callbacks.onStatsChange({
          worldId: this.activeWorld.id,
          meshCount,
          loadedGlbs: Array.from(this.loadedGlbs),
          playerPosition: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
        });
      }
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  async loadWorld(targetId: WorldId, options?: { silent?: boolean }): Promise<void> {
    if (this.switching) return;
    const factory = this.worldFactories.get(targetId);
    if (!factory) {
      this.callbacks.onToast(`站点「${WORLD_CATALOG[targetId].title}」正在筹备中，敬请期待下一阶段。`, 'info');
      return;
    }

    this.switching = true;
    this.clearMovementKeys();
    this.callbacks.onPlacementUIChange(null);
    this.callbacks.onNarrativeNoteChange(null);
    this.cameraRig.setOverride(null);

    const meta = WORLD_CATALOG[targetId];
    if (!options?.silent) {
      this.audio.playWhistle();
      this.journey.setTransition({
        active: true,
        title: meta.title,
        subtitle: `${meta.chapter} · ${meta.subtitle}`,
      });
      await this.sleep(520);
    }

    // Unmount previous world cleanly
    if (this.activeWorld) {
      this.activeWorld.unmount();
      this.activeWorld = null;
    }
    this.interactions.clear();
    this.controller.setFallHandler(-20, null);
    this.loadedGlbs.clear();
    if (this.heroAvatarLoaded && HERO_GLB_SLOTS.heroTraveler) {
      this.loadedGlbs.add(HERO_GLB_SLOTS.heroTraveler.split('/').pop() ?? 'hero-traveler.glb');
    }
    this.clearScene();

    // Re-attach player avatar
    this.scene.add(this.controller.avatar.group);

    const nextWorld = factory();
    const ctx: WorldContext = {
      scene: this.scene,
      assetLoader: this.assetLoader,
      audio: this.audio,
      journey: this.journey,
      controller: this.controller,
      cameraRig: this.cameraRig,
      interactions: this.interactions,
      registerLoadedGlb: (name: string) => this.loadedGlbs.add(name),
      showToast: (text, tone) => this.callbacks.onToast(text, tone),
      setPlacementUI: (state) => {
        this.callbacks.onPlacementUIChange(state);
        this.setModalBlocked(Boolean(state?.active));
      },
      openNarrativeNote: (note) => {
        this.callbacks.onNarrativeNoteChange(note);
        this.setModalBlocked(Boolean(note));
      },
      openJourneyMap: () => this.callbacks.onOpenJourneyMap(),
      requestWorldChange: (world) => {
        void this.loadWorld(world);
      },
      setCameraOverride: (override: CameraOverride | null) => {
        this.cameraRig.setOverride(override);
      },
    };

    try {
      const spawn = await nextWorld.mount(ctx);
      this.activeWorld = nextWorld;
      this.controller.teleport(spawn.position, spawn.yaw);
      this.cameraRig.setOrbit(spawn.yaw + Math.PI, 0.28, targetId === 'train' ? 4.2 : 6.4);
      this.cameraRig.snapToTarget(spawn.position);
      this.journey.setCurrentWorld(targetId);
      this.audio.setWorldAmbience(targetId);

      // Silently lazy-preload the next recommended station's assets in the background
      const nextStation: WorldId =
        targetId === 'train'
          ? 'desk'
          : targetId === 'desk'
            ? 'garden'
            : targetId === 'garden'
              ? 'terminus'
              : 'train';
      this.assetLoader.preloadUrls([
        SKYBOX_PANORAMAS[nextStation],
        ...getPreloadGlbsForWorld(nextStation),
      ]);
    } catch (err) {
      console.error('Failed to mount world:', targetId, err);
      this.callbacks.onToast(`场景加载遇到问题：${String(err)}`, 'info');
    }

    if (!options?.silent) {
      await this.sleep(360);
      this.journey.setTransition(null);
    }
    this.switching = false;
  }

  triggerInteraction(): void {
    this.interactions.triggerActive();
  }

  private clearScene(): void {
    const keep = this.controller.avatar.group;
    for (let i = this.scene.children.length - 1; i >= 0; i--) {
      const child = this.scene.children[i];
      if (child === keep) continue;
      this.scene.remove(child);
    }
    this.scene.fog = null;
    this.scene.background = null;
  }

  private clearMovementKeys(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.sprint = false;
  }

  private onResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.cameraRig.resize(width, height);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'KeyP') {
      if (this.journey.getSnapshot().started && !this.switching && !this.inputBlockedByModal) {
        e.preventDefault();
        this.callbacks.onTogglePhotoMode?.();
      }
      return;
    }

    if (e.code === 'KeyM' || e.code === 'Tab') {
      if (this.journey.getSnapshot().started && !this.switching) {
        e.preventDefault();
        this.callbacks.onOpenJourneyMap();
      }
      return;
    }

    if (this.inputBlockedByModal || !this.journey.getSnapshot().started) return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'Space':
        e.preventDefault();
        this.input.jump = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = true;
        break;
      case 'KeyE':
      case 'Enter':
        this.audio.unlock();
        this.interactions.triggerActive();
        break;
      default:
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'Space':
        this.input.jump = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.sprint = false;
        break;
      default:
        break;
    }
  };

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.activeWorld?.unmount();
    this.cameraRig.detach();
    this.controller.dispose();
    this.audio.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

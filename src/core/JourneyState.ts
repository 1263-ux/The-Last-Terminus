import { KeepsakeId, WorldId } from './types';

export interface JourneyFlags {
  deskBridgePlaced: boolean;
  deskTownLit: boolean;
  deskNoteRead: boolean;
  gardenVistaReached: boolean;
  terminusEndingSeen: boolean;
}

export interface TransitionOverlayState {
  active: boolean;
  title: string;
  subtitle: string;
}

export interface JourneySnapshot {
  started: boolean;
  currentWorld: WorldId;
  previousWorld: WorldId | null;
  visitedWorlds: WorldId[];
  unlockedWorlds: WorldId[];
  keepsakes: KeepsakeId[];
  flags: JourneyFlags;
  objectiveText: string;
  transition: TransitionOverlayState | null;
  freeSelectEnabled: boolean;
}

type Listener = (snapshot: JourneySnapshot) => void;

const STORAGE_KEY = 'the-last-terminus-v2-journey';

export function createInitialSnapshot(): JourneySnapshot {
  return {
    started: false,
    currentWorld: 'train',
    previousWorld: null,
    visitedWorlds: ['train'],
    unlockedWorlds: ['train', 'desk'],
    keepsakes: [],
    flags: {
      deskBridgePlaced: false,
      deskTownLit: false,
      deskNoteRead: false,
      gardenVistaReached: false,
      terminusEndingSeen: false,
    },
    objectiveText: '登上天空列车，在车厢中查看旅程地图并前往第一站：书桌站《桌面以下》。',
    transition: null,
    freeSelectEnabled: false,
  };
}

export class JourneyStateStore {
  private state: JourneySnapshot;
  private listeners = new Set<Listener>();
  private persistEnabled: boolean;

  constructor(options?: { persist?: boolean }) {
    this.persistEnabled = options?.persist ?? typeof window !== 'undefined';
    this.state = this.loadFromStorage() ?? createInitialSnapshot();
  }

  getSnapshot(): JourneySnapshot {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.saveToStorage();
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private update(patch: Partial<JourneySnapshot>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  startJourney(): void {
    if (this.state.started) return;
    this.update({
      started: true,
      objectiveText: this.computeObjective(this.state.currentWorld, this.state.flags),
    });
  }

  setTransition(transition: TransitionOverlayState | null): void {
    this.update({ transition });
  }

  setCurrentWorld(world: WorldId): void {
    const visited = this.state.visitedWorlds.includes(world)
      ? this.state.visitedWorlds
      : [...this.state.visitedWorlds, world];

    this.update({
      previousWorld: this.state.currentWorld,
      currentWorld: world,
      visitedWorlds: visited,
      objectiveText: this.computeObjective(world, this.state.flags),
    });
  }

  unlockWorld(world: WorldId): void {
    if (this.state.unlockedWorlds.includes(world)) return;
    this.update({
      unlockedWorlds: [...this.state.unlockedWorlds, world],
    });
  }

  setFreeSelect(enabled: boolean): void {
    this.update({
      freeSelectEnabled: enabled,
      unlockedWorlds: enabled
        ? ['train', 'desk', 'garden', 'terminus']
        : this.state.unlockedWorlds,
    });
  }

  canTravelTo(world: WorldId): boolean {
    return this.state.freeSelectEnabled || this.state.unlockedWorlds.includes(world);
  }

  setFlag<K extends keyof JourneyFlags>(key: K, value: JourneyFlags[K]): void {
    const flags: JourneyFlags = { ...this.state.flags, [key]: value };
    let unlockedWorlds = [...this.state.unlockedWorlds];
    let keepsakes = [...this.state.keepsakes];

    if (key === 'deskTownLit' && value) {
      if (!unlockedWorlds.includes('garden')) unlockedWorlds.push('garden');
      if (!keepsakes.includes('desk-map')) keepsakes.push('desk-map');
    }

    if (key === 'gardenVistaReached' && value) {
      if (!unlockedWorlds.includes('terminus')) unlockedWorlds.push('terminus');
      if (!keepsakes.includes('garden-seed')) keepsakes.push('garden-seed');
    }

    if (key === 'terminusEndingSeen' && value) {
      if (!keepsakes.includes('terminus-ticket')) keepsakes.push('terminus-ticket');
    }

    this.update({
      flags,
      unlockedWorlds,
      keepsakes,
      objectiveText: this.computeObjective(this.state.currentWorld, flags),
    });
  }

  resetJourney(): void {
    const fresh = createInitialSnapshot();
    fresh.started = true;
    this.state = fresh;
    this.emit();
  }

  private computeObjective(world: WorldId, flags: JourneyFlags): string {
    if (world === 'train') {
      if (!flags.deskTownLit) {
        return '在车厢查看旅程地图，或走向车门前往第一站：书桌站《桌面以下》。';
      }
      if (!flags.gardenVistaReached) {
        return '书桌站纪念物已归位。通过旅程地图前往第二站：失重花园。';
      }
      if (!flags.terminusEndingSeen) {
        return '两处世界的记忆已收集。启程前往最终站：云海尽头。';
      }
      return '旅程已完成。随时可通过旅程地图重游任意一站，或静静眺望窗外云海。';
    }

    if (world === 'desk') {
      if (!flags.deskBridgePlaced) {
        return '观察断裂的书谷与支点，靠近木尺按 [E] 进入整理摆放模式搭起通路。';
      }
      if (!flags.deskTownLit) {
        return '木尺桥已落位！亲自走过木尺桥，抵达前方的铅笔盒小镇。';
      }
      return '铅笔盒小镇灯火已亮起。可继续探索书脊高台，或返回书桌站台乘车离开。';
    }

    if (world === 'garden') {
      if (!flags.gardenVistaReached) {
        return '断桥无法直行。观察悬浮根系与倒悬温室的走向，寻找通往花冠观景台的路。';
      }
      return '你已抵达花冠观景台。轻转视角回望来路，或返回入口浮岛乘车前往云海尽头。';
    }

    if (!flags.terminusEndingSeen) {
      return '沿着暖金暮色的站台漫步，走向铁轨消逝在云海中的观景台。';
    }
    return '停留在云海尽头自由观景，或随时返回车厢重游旅程。';
  }

  private loadFromStorage(): JourneySnapshot | null {
    if (!this.persistEnabled) return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<JourneySnapshot>;
      const base = createInitialSnapshot();
      return {
        ...base,
        ...parsed,
        started: false, // Always show the poetic title card on fresh page load
        transition: null,
        flags: { ...base.flags, ...(parsed.flags ?? {}) },
      };
    } catch {
      return null;
    }
  }

  private saveToStorage(): void {
    if (!this.persistEnabled) return;
    try {
      const toSave: JourneySnapshot = {
        ...this.state,
        transition: null,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore private-mode storage failures
    }
  }
}

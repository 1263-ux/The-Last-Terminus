import * as THREE from 'three';
import { Interactable } from '../core/types';

export class InteractionSystem {
  private items: Interactable[] = [];
  private activeTarget: Interactable | null = null;
  private onChange: ((target: Interactable | null) => void) | null = null;

  setListener(cb: (target: Interactable | null) => void): void {
    this.onChange = cb;
  }

  clear(): void {
    this.items = [];
    this.setActive(null);
  }

  register(item: Interactable): void {
    this.items.push(item);
  }

  unregister(id: string): void {
    this.items = this.items.filter((i) => i.id !== id);
    if (this.activeTarget?.id === id) {
      this.setActive(null);
    }
  }

  getActive(): Interactable | null {
    return this.activeTarget;
  }

  update(playerPos: THREE.Vector3): void {
    let best: Interactable | null = null;
    let bestDist = Infinity;

    for (const item of this.items) {
      if (!item.active) continue;
      const d = playerPos.distanceTo(item.position);
      if (d <= item.radius && d < bestDist) {
        bestDist = d;
        best = item;
      }
    }

    if (best !== this.activeTarget) {
      this.setActive(best);
    }
  }

  triggerActive(): boolean {
    if (!this.activeTarget || !this.activeTarget.active) return false;
    this.activeTarget.onInteract();
    return true;
  }

  private setActive(target: Interactable | null): void {
    this.activeTarget = target;
    this.onChange?.(target);
  }
}

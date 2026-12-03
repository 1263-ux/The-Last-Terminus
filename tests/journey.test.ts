import { describe, expect, it } from 'vitest';
import { JourneyStateStore } from '../src/core/JourneyState';

describe('JourneyStateStore', () => {
  it('starts on train with desk unlocked and zero keepsakes', () => {
    const store = new JourneyStateStore({ persist: false });
    const snap = store.getSnapshot();

    expect(snap.started).toBe(false);
    expect(snap.currentWorld).toBe('train');
    expect(snap.unlockedWorlds).toEqual(['train', 'desk']);
    expect(snap.keepsakes).toEqual([]);
    expect(store.canTravelTo('desk')).toBe(true);
    expect(store.canTravelTo('garden')).toBe(false);
    expect(store.canTravelTo('terminus')).toBe(false);
  });

  it('progresses through Desk -> Garden -> Terminus unlocking worlds and keepsakes', () => {
    const store = new JourneyStateStore({ persist: false });
    store.startJourney();
    store.setCurrentWorld('desk');

    store.setFlag('deskBridgePlaced', true);
    expect(store.getSnapshot().objectiveText).toContain('走过木尺桥');

    store.setFlag('deskTownLit', true);
    expect(store.canTravelTo('garden')).toBe(true);
    expect(store.getSnapshot().keepsakes).toContain('desk-map');

    store.setCurrentWorld('garden');
    store.setFlag('gardenVistaReached', true);
    expect(store.canTravelTo('terminus')).toBe(true);
    expect(store.getSnapshot().keepsakes).toContain('garden-seed');

    store.setCurrentWorld('terminus');
    store.setFlag('terminusEndingSeen', true);
    expect(store.getSnapshot().keepsakes).toEqual(['desk-map', 'garden-seed', 'terminus-ticket']);
  });

  it('resets journey cleanly while remaining started', () => {
    const store = new JourneyStateStore({ persist: false });
    store.startJourney();
    store.setFlag('deskTownLit', true);
    store.resetJourney();

    const snap = store.getSnapshot();
    expect(snap.started).toBe(true);
    expect(snap.currentWorld).toBe('train');
    expect(snap.keepsakes).toEqual([]);
    expect(snap.flags.deskTownLit).toBe(false);
    expect(snap.unlockedWorlds).toEqual(['train', 'desk']);
  });
});

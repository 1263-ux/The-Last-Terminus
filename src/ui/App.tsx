import React, { useEffect, useRef, useState } from 'react';
import { GameEngine } from '../core/Engine';
import { JourneySnapshot, JourneyStateStore } from '../core/JourneyState';
import {
  Interactable,
  NarrativeNote,
  PlacementUIState,
  WORLD_CATALOG,
  WorldId,
  WorldRuntimeStats,
} from '../core/types';
import { TrainWorld } from '../worlds/train/TrainWorld';
import { DeskWorld } from '../worlds/desk/DeskWorld';
import { GardenWorld } from '../worlds/garden/GardenWorld';
import { TerminusWorld } from '../worlds/terminus/TerminusWorld';

const STATION_ORDER: WorldId[] = ['train', 'desk', 'garden', 'terminus'];

const IMPLEMENTED_WORLDS = new Set<WorldId>(['train', 'desk', 'garden', 'terminus']);

export const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const journeyRef = useRef<JourneyStateStore | null>(null);

  const [snapshot, setSnapshot] = useState<JourneySnapshot | null>(null);
  const [interactable, setInteractable] = useState<Interactable | null>(null);
  const [placementUI, setPlacementUI] = useState<PlacementUIState | null>(null);
  const [narrativeNote, setNarrativeNote] = useState<NarrativeNote | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [letterbox, setLetterbox] = useState(true);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone?: string } | null>(null);
  const [stats, setStats] = useState<WorldRuntimeStats | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    const journey = new JourneyStateStore();
    journeyRef.current = journey;
    setSnapshot(journey.getSnapshot());
    const unsub = journey.subscribe((next) => setSnapshot(next));

    const pushToast = (text: string, tone?: 'warm' | 'info' | 'keepsake') => {
      setToast({ text, tone });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
    };

    const engine = new GameEngine(host, journey, {
      onInteractableChange: setInteractable,
      onToast: pushToast,
      onPlacementUIChange: setPlacementUI,
      onNarrativeNoteChange: setNarrativeNote,
      onOpenJourneyMap: () => {
        setPhotoMode(false);
        setMapOpen((prev) => !prev);
      },
      onTogglePhotoMode: () => setPhotoMode((prev) => !prev),
      onStatsChange: setStats,
    });
    engineRef.current = engine;

    // Register all four journey spaces: Shared Sky Train Hub + Desk + Garden + Last Terminus
    engine.registerWorld('train', () => new TrainWorld());
    engine.registerWorld('desk', () => new DeskWorld());
    engine.registerWorld('garden', () => new GardenWorld());
    engine.registerWorld('terminus', () => new TerminusWorld());

    engine.start();
    void engine.loadWorld(journey.getSnapshot().currentWorld, { silent: true });

    // Expose lightweight dev hook for automated browser inspection
    (window as unknown as Record<string, unknown>).__TLT_DEBUG__ = {
      travel: (id: WorldId) => engine.loadWorld(id),
      getSnapshot: () => journey.getSnapshot(),
      setFlag: (k: keyof JourneySnapshot['flags'], v: boolean) => journey.setFlag(k, v),
      teleport: (x: number, y: number, z: number) => {
        engine.controller.teleport(engine.controller.position.clone().set(x, y, z));
      },
      triggerInteract: () => engine.triggerInteraction(),
      setPhotoMode: (on: boolean) => setPhotoMode(on),
      setPaused: (p: boolean) => engine.setPaused(p),
      renderSingleFrame: () => engine.renderSingleFrame(),
    };

    return () => {
      unsub();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Esc exits photo mode, L toggles cinema letterbox while in photo mode
  useEffect(() => {
    if (!photoMode) return;
    const onPhotoKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setPhotoMode(false);
      } else if (e.code === 'KeyL') {
        setLetterbox((v) => !v);
      }
    };
    window.addEventListener('keydown', onPhotoKey);
    return () => window.removeEventListener('keydown', onPhotoKey);
  }, [photoMode]);

  // Keep modal blocking synced with map / note / placement UI
  useEffect(() => {
    const blocked = mapOpen || Boolean(narrativeNote) || Boolean(placementUI?.active);
    engineRef.current?.setModalBlocked(blocked);
  }, [mapOpen, narrativeNote, placementUI]);

  const handleBoardTrain = () => {
    const engine = engineRef.current;
    const journey = journeyRef.current;
    if (!engine || !journey) return;
    engine.audio.unlock();
    engine.audio.playWhistle();
    journey.startJourney();
    engine.audio.setWorldAmbience(journey.getSnapshot().currentWorld);
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.audio.unlock();
    const next = !muted;
    setMuted(next);
    engine.audio.setMuted(next);
  };

  const handleSelectStation = (id: WorldId) => {
    const engine = engineRef.current;
    const journey = journeyRef.current;
    if (!engine || !journey) return;
    if (id === journey.getSnapshot().currentWorld) {
      setMapOpen(false);
      return;
    }
    if (!IMPLEMENTED_WORLDS.has(id)) {
      setToast({
        text: `「${WORLD_CATALOG[id].title}」将在下一开发阶段开放，敬请期待。`,
        tone: 'info',
      });
      return;
    }
    setMapOpen(false);
    void engine.loadWorld(id);
  };

  const handleReset = () => {
    const journey = journeyRef.current;
    const engine = engineRef.current;
    if (!journey || !engine) return;
    journey.resetJourney();
    setMapOpen(false);
    void engine.loadWorld('train');
  };

  const currentMeta = snapshot ? WORLD_CATALOG[snapshot.currentWorld] : WORLD_CATALOG.train;

  return (
    <div className="app-root">
      <div ref={mountRef} className="canvas-host" />

      {/* Live Diorama Title Overlay (unobstructed 3D Sky Train window view) */}
      {snapshot && !snapshot.started && (
        <div className="title-overlay">
          <div className="title-card">
            <div className="title-eyebrow">THE LAST TERMINUS · v2.0</div>
            <h1 className="title-heading">天空列车的最后一站</h1>
            <p className="title-tagline">
              一列穿越不同尺度与空间法则的天空列车；一段从微缩书桌、失重花园走向云海尽头的温柔旅程。
            </p>
            <button className="btn-primary" onClick={handleBoardTrain}>
              登上列车 · 启程
            </button>
            <div className="title-controls-hint">
              WASD 移动 · 鼠标拖拽环视 · 空格跳跃 · E 交互 · M 地图 · P 留影
            </div>
          </div>
        </div>
      )}

      {/* Cinema Photo Mode Letterbox & Exit Pill */}
      {snapshot?.started && photoMode && (
        <>
          {letterbox && (
            <>
              <div className="photo-letterbox-top" />
              <div className="photo-letterbox-bottom" />
            </>
          )}
          <div className="photo-mode-pill">
            <span>绘本留影模式 · 拖拽环视 / 滚轮缩放</span>
            <button className="photo-chip" onClick={() => setLetterbox((v) => !v)}>
              {letterbox ? '画幅：2.35:1 (L)' : '画幅：全屏 (L)'}
            </button>
            <button className="photo-chip" onClick={() => setPhotoMode(false)}>
              退出 (P / Esc)
            </button>
          </div>
        </>
      )}

      {/* Active Gameplay HUD */}
      {snapshot && snapshot.started && !photoMode && (
        <>
          <div className="hud-top">
            <div className="hud-location">
              <div className="hud-chapter">{currentMeta.chapter}</div>
              <div className="hud-world-title">{currentMeta.title}</div>
              <div className="hud-objective">{snapshot.objectiveText}</div>
            </div>

            <div className="hud-actions">
              <button className="btn-secondary" onClick={() => setMapOpen(true)}>
                旅程地图 (M)
              </button>
              <button className="btn-secondary" onClick={() => setPhotoMode(true)}>
                绘本留影 (P)
              </button>
              <button className="btn-secondary" onClick={handleToggleMute}>
                {muted ? '声音：静音' : '声音：开启'}
              </button>
              <button className="btn-secondary" onClick={() => setShowDebug((v) => !v)}>
                {showDebug ? '隐藏诊断' : '诊断'}
              </button>
            </div>
          </div>

          {showDebug && stats && (
            <div
              style={{
                position: 'absolute',
                top: 120,
                right: 20,
                background: 'rgba(15,20,30,0.82)',
                border: '1px solid rgba(232,179,102,0.35)',
                borderRadius: 10,
                padding: '10px 14px',
                fontSize: 11.5,
                color: '#d8dfec',
                zIndex: 16,
                lineHeight: 1.6,
              }}
            >
              <div>World: {stats.worldId}</div>
              <div>Pos: {stats.playerPosition.join(', ')}</div>
              <div>Meshes: {stats.meshCount}</div>
              <div>GLBs ({stats.loadedGlbs.length}): {stats.loadedGlbs.join(', ') || 'none'}</div>
            </div>
          )}

          {/* Bottom Interaction Prompt */}
          {interactable && !placementUI?.active && !mapOpen && !narrativeNote && (
            <button
              className="interact-prompt"
              onClick={() => engineRef.current?.triggerInteraction()}
            >
              <span className="interact-key">E</span>
              <div style={{ textAlign: 'left' }}>
                <div className="interact-label">{interactable.label}</div>
                {interactable.hint && <div className="interact-hint">{interactable.hint}</div>}
              </div>
            </button>
          )}

          {/* Desk World Oblique Placement Mode Panel */}
          {placementUI?.active && (
            <div className="placement-panel">
              <div className="placement-title">{placementUI.title}</div>
              <div className="placement-desc">{placementUI.instruction}</div>

              <div className="placement-slots">
                {placementUI.slots.map((slot, idx) => {
                  const selected = idx === placementUI.selectedIndex;
                  return (
                    <button
                      key={slot.id}
                      className={`slot-card ${selected ? 'selected' : ''} ${
                        slot.valid ? 'valid' : 'invalid'
                      }`}
                      onClick={() => placementUI.onSelect(idx)}
                    >
                      <div className="slot-header">
                        <span className={`slot-dot ${slot.valid ? 'valid' : 'invalid'}`} />
                        <span>{slot.label}</span>
                      </div>
                      <div className="slot-reason">{slot.reason}</div>
                    </button>
                  );
                })}
              </div>

              <div className="placement-footer">
                <button className="btn-secondary" onClick={placementUI.onCancel}>
                  取消返回
                </button>
                <button className="btn-primary" onClick={placementUI.onConfirm}>
                  确认摆放
                </button>
              </div>
            </div>
          )}

          <div className="hud-controls-bar">
            WASD 移动 · 拖拽鼠标旋转视角 · 滚轮缩放 · 空格跳跃 · E 交互 · M 旅程地图 · P 留影
          </div>
        </>
      )}

      {/* Toast */}
      {toast && !photoMode && (
        <div className={`toast-banner ${toast.tone === 'keepsake' ? 'keepsake' : ''}`}>
          {toast.text}
        </div>
      )}

      {/* Journey Map Modal */}
      {mapOpen && snapshot && (
        <div className="modal-backdrop" onClick={() => setMapOpen(false)}>
          <div className="map-modal" onClick={(e) => e.stopPropagation()}>
            <div className="map-header">
              <div>
                <div className="hud-chapter">SKY TRAIN ROUTE MAP</div>
                <div className="map-title">天空列车旅程地图</div>
              </div>
              <button className="btn-secondary" onClick={() => setMapOpen(false)}>
                关闭
              </button>
            </div>

            <div className="map-grid">
              {STATION_ORDER.map((id) => {
                const meta = WORLD_CATALOG[id];
                const isCurrent = snapshot.currentWorld === id;
                const implemented = IMPLEMENTED_WORLDS.has(id);
                const unlocked = snapshot.freeSelectEnabled || snapshot.unlockedWorlds.includes(id);

                let statusLabel = '点击前往';
                if (isCurrent) statusLabel = '当前所在站点';
                else if (!implemented) statusLabel = 'Phase 2/3 开发中';
                else if (!unlocked) statusLabel = '完成前站后解锁';

                return (
                  <button
                    key={id}
                    className={`station-card ${isCurrent ? 'current' : ''}`}
                    disabled={!implemented || (!unlocked && !isCurrent)}
                    onClick={() => handleSelectStation(id)}
                  >
                    <div>
                      <div className="station-chapter">{meta.chapter}</div>
                      <div className="station-name">{meta.title}</div>
                      <div className="station-desc">{meta.description}</div>
                    </div>
                    <div className="station-badge">{statusLabel}</div>
                  </button>
                );
              })}
            </div>

            <div className="map-footer">
              <div>
                已收集纪念物：{snapshot.keepsakes.length} / 3
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  className="btn-secondary"
                  onClick={() =>
                    journeyRef.current?.setFreeSelect(!snapshot.freeSelectEnabled)
                  }
                >
                  {snapshot.freeSelectEnabled ? '已开启全站自由漫游' : '解锁全站自由预览'}
                </button>
                <button className="btn-secondary" onClick={handleReset}>
                  重置旅程进度
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Parchment Narrative Note Modal */}
      {narrativeNote && (
        <div className="modal-backdrop" onClick={() => setNarrativeNote(null)}>
          <div className="note-modal" onClick={(e) => e.stopPropagation()}>
            <div className="note-title">{narrativeNote.title}</div>
            {narrativeNote.lines.map((line, i) => (
              <p className="note-line" key={i}>
                {line}
              </p>
            ))}
            {narrativeNote.signature && (
              <div className="note-signature">{narrativeNote.signature}</div>
            )}
            <div style={{ textAlign: 'right' }}>
              <button className="btn-primary" onClick={() => setNarrativeNote(null)}>
                收起便签
              </button>
            </div>
          </div>
        </div>
      )}

      {/* World Transition Curtain */}
      {snapshot?.transition?.active && (
        <div className="transition-curtain">
          <div className="transition-sub">{snapshot.transition.subtitle}</div>
          <div className="transition-title">{snapshot.transition.title}</div>
        </div>
      )}
    </div>
  );
};

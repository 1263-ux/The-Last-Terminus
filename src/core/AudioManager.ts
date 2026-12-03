import { WorldId } from './types';

/**
 * Unified Web Audio soundscape & tactile SFX manager.
 * Provides immediate warm procedural ambience & chimes with zero external failures,
 * while remaining ready to layer licensed external music tracks later.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private ambientInterval: number | null = null;
  private currentAmbience: WorldId | null = null;
  private muted = false;
  private volume = 0.55;
  private lastStepTime = 0;

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.currentAmbience && this.ambientNodes.length === 0) {
      this.startAmbience(this.currentAmbience);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
  }

  setWorldAmbience(world: WorldId): void {
    if (this.currentAmbience === world && this.ambientNodes.length > 0) return;
    this.currentAmbience = world;
    this.stopAmbienceNodes();
    if (!this.ctx || !this.masterGain) return;
    this.startAmbience(world);
  }

  private stopAmbienceNodes(): void {
    if (this.ambientInterval !== null) {
      window.clearInterval(this.ambientInterval);
      this.ambientInterval = null;
    }
    for (const node of this.ambientNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.ambientNodes = [];
  }

  private startAmbience(world: WorldId): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const bedGain = this.ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, now);
    bedGain.gain.exponentialRampToValueAtTime(0.11, now + 1.8);
    bedGain.connect(this.masterGain);
    this.ambientNodes.push(bedGain);

    // Filtered pink-ish wind/cabin bed
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.5;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = world === 'train' ? 220 : world === 'desk' ? 320 : world === 'garden' ? 680 : 480;
    noise.connect(filter);
    filter.connect(bedGain);
    noise.start();
    this.ambientNodes.push(noise, filter);

    // Gentle warm harmonic drone unique to each world
    const chordFreqs: Record<WorldId, number[]> = {
      train: [146.83, 220.0, 293.66], // D warm fifths
      desk: [196.0, 246.94, 293.66], // G cozy major
      garden: [220.0, 329.63, 392.0, 493.88], // Am9 airy
      terminus: [174.61, 220.0, 261.63, 329.63], // Fmaj7 wide sunset
    };

    for (const freq of chordFreqs[world]) {
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      oscGain.gain.value = world === 'terminus' ? 0.09 : 0.055;
      osc.connect(oscGain);
      oscGain.connect(bedGain);
      osc.start();
      this.ambientNodes.push(osc, oscGain);
    }

    // Subtle train rail pulse when in train
    if (world === 'train') {
      this.ambientInterval = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || this.muted) return;
        this.triggerSoftPulse(78, 0.025, 0.09);
        window.setTimeout(() => this.triggerSoftPulse(68, 0.02, 0.08), 160);
      }, 1650);
    }
  }

  private triggerSoftPulse(freq: number, gainPeak: number, duration: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playWhistle(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [392.0, 493.88, 587.33]; // Warm G-B-D vintage whistle
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 0.985, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.25);
      osc.frequency.setValueAtTime(f, now + 1.1);
      osc.frequency.exponentialRampToValueAtTime(f * 0.97, now + 1.75);

      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.28);
      gain.gain.setValueAtTime(0.055, now + 1.15);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.9);
    }
  }

  playStep(surface: 'wood' | 'paper' | 'stone' = 'wood'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastStepTime < 340) return;
    this.lastStepTime = nowMs;
    const freq = surface === 'paper' ? 190 : surface === 'stone' ? 145 : 165;
    this.triggerSoftPulse(freq + (Math.random() - 0.5) * 20, 0.028, 0.065);
  }

  playInteract(): void {
    this.unlock();
    this.playBellNote(587.33, 0.08, 0.45, 0);
    this.playBellNote(880.0, 0.05, 0.5, 0.07);
  }

  playPlaceSuccess(): void {
    this.unlock();
    this.triggerSoftPulse(135, 0.09, 0.12);
    this.playBellNote(523.25, 0.08, 0.55, 0.04);
    this.playBellNote(659.25, 0.08, 0.65, 0.14);
    this.playBellNote(783.99, 0.09, 0.9, 0.24);
  }

  playPlaceInvalid(): void {
    this.unlock();
    this.triggerSoftPulse(115, 0.08, 0.14);
    this.triggerSoftPulse(92, 0.07, 0.18);
  }

  playKeepsake(): void {
    this.unlock();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this.playBellNote(n, 0.075, 1.1, idx * 0.11));
  }

  playEndingChord(): void {
    this.unlock();
    const notes = [261.63, 329.63, 392.0, 493.88, 587.33];
    notes.forEach((n, idx) => this.playBellNote(n, 0.065, 3.6, idx * 0.18));
  }

  private playBellNote(freq: number, peak: number, dur: number, delaySec: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t0 = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  dispose(): void {
    this.stopAmbienceNodes();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

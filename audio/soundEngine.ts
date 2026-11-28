export type MusicTrackMode = 'menu' | 'explore' | 'battle';

const MENU_PROGRESSION: number[][] = [
  [261.63, 329.63, 392.0, 493.88, 587.33], // Cmaj9
  [220.0, 261.63, 329.63, 392.0, 493.88], // Am9
  [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
  [196.0, 246.94, 293.66, 392.0, 440.0], // G6
];

const BATTLE_PROGRESSION: number[][] = [
  [146.83, 220.0, 293.66, 349.23, 440.0], // Dm
  [116.54, 174.61, 233.08, 293.66, 349.23], // Bb
  [130.81, 196.0, 261.63, 329.63, 392.0], // C
  [110.0, 164.81, 220.0, 261.63, 329.63], // Am
];

const HARP_PATTERN = [0, 2, 1, 3, 4, 2, 3, 1];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private masterVolume = 0.55;
  private sfxEnabled = true;
  private musicEnabled = true;
  private trackMode: MusicTrackMode = 'menu';
  private musicTimer: number | null = null;
  private currentChord: number[] = [261.63, 329.63, 392.0, 493.88];
  private stepIdx = 0;
  private gestureHooked = false;

  constructor() {
    this.hookFirstUserGesture();
  }

  private hookFirstUserGesture(): void {
    if (typeof window === 'undefined' || this.gestureHooked) return;
    this.gestureHooked = true;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && this.musicEnabled && this.musicTimer === null) {
        this.startAmbientMusic();
      }
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && (!this.musicGain || !this.musicFilter)) {
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.setValueAtTime(1450, this.ctx.currentTime);
      this.musicFilter.Q.setValueAtTime(0.7, this.ctx.currentTime);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(1, this.ctx.currentTime);

      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public configure(opts: { masterVolume: number; sfxEnabled: boolean; musicEnabled: boolean }): void {
    this.masterVolume = opts.masterVolume;
    this.sfxEnabled = opts.sfxEnabled;
    const toggled = opts.musicEnabled !== this.musicEnabled;
    this.musicEnabled = opts.musicEnabled;

    if (this.musicGain && this.ctx) {
      const target = this.musicEnabled ? 1 : 0.0001;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }

    if (toggled || (this.musicEnabled && this.musicTimer === null)) {
      if (this.musicEnabled) this.startAmbientMusic();
      else this.stopAmbientMusic();
    }
  }

  public setLocationChord(chord: number[]): void {
    if (chord.length > 0) this.currentChord = chord;
  }

  public setMusicTrack(mode: MusicTrackMode): void {
    if (this.trackMode === mode) return;
    this.trackMode = mode;
    this.stepIdx = 0;
    if (this.musicEnabled) {
      this.startAmbientMusic();
    }
  }

  public startAmbientMusic(): void {
    if (typeof window === 'undefined' || !this.musicEnabled) return;
    this.stopAmbientMusic();
    const intervalMs = this.trackMode === 'battle' ? 540 : 680;
    this.musicTimer = window.setInterval(() => {
      this.tickMusicStep();
    }, intervalMs);
  }

  public stopAmbientMusic(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private tickMusicStep(): void {
    if (!this.musicEnabled || this.masterVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.musicFilter) return;

    const barIdx = Math.floor(this.stepIdx / 8);
    const beatInBar = this.stepIdx % 8;
    this.stepIdx += 1;

    let chord: number[];
    if (this.trackMode === 'battle') {
      chord = BATTLE_PROGRESSION[barIdx % BATTLE_PROGRESSION.length];
    } else if (this.trackMode === 'explore') {
      const root = this.currentChord[0] ?? 261.63;
      const third = this.currentChord[1] ?? root * 1.25;
      const fifth = this.currentChord[2] ?? root * 1.5;
      const seventh = this.currentChord[3] ?? root * 1.875;
      // Gently alternate between home chord and warm IV/V coloration every 8 beats
      if (barIdx % 2 === 0) {
        chord = [root * 0.5, root, third, fifth, seventh];
      } else {
        chord = [root * 0.75, root * 1.125, third * 1.125, fifth, seventh * 1.06];
      }
    } else {
      chord = MENU_PROGRESSION[barIdx % MENU_PROGRESSION.length];
    }

    // Warm pad bass & fifth at start of each bar
    if (beatInBar === 0) {
      const padVol = (this.trackMode === 'battle' ? 0.032 : 0.028) * this.masterVolume;
      const padDur = this.trackMode === 'battle' ? 2.1 : 2.7;
      this.playMusicVoice(chord[0], padDur, 'triangle', padVol, 0, 0.25);
      this.playMusicVoice(chord[2] ?? chord[1], padDur * 0.9, 'sine', padVol * 0.85, 0.05, 0.35);
    }

    // Gentle mid-bar pulse in battle mode for rhythmic forward momentum
    if (this.trackMode === 'battle' && beatInBar === 4) {
      this.playMusicVoice(chord[1], 0.9, 'triangle', 0.025 * this.masterVolume, 0, 0.06);
    }

    // Harp / Celesta arpeggio melody note
    const noteSlot = HARP_PATTERN[beatInBar % HARP_PATTERN.length] % chord.length;
    const rawFreq = chord[noteSlot];
    const melodyFreq = rawFreq < 220 ? rawFreq * 2 : rawFreq;
    const harpVol = (this.trackMode === 'battle' ? 0.032 : 0.026) * this.masterVolume;
    const skipRest = this.trackMode !== 'battle' && beatInBar === 7 && barIdx % 2 === 1;
    if (!skipRest) {
      this.playMusicVoice(melodyFreq, this.trackMode === 'battle' ? 0.55 : 0.85, 'sine', harpVol, 0, 0.02);
    }
  }

  private playMusicVoice(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0,
    attack = 0.03
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicFilter || ctx.state !== 'running') return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainVal), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  private playTone(freq: number, duration: number, type: OscillatorType, gainVal: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainVal), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  public playClick(): void {
    if (!this.sfxEnabled) return;
    this.playTone(540, 0.08, 'triangle', 0.08 * this.masterVolume);
  }

  public playCardSelect(): void {
    if (!this.sfxEnabled) return;
    this.playTone(620, 0.07, 'sine', 0.075 * this.masterVolume);
    this.playTone(830, 0.08, 'triangle', 0.05 * this.masterVolume, 0.025);
  }

  public playCardDraw(): void {
    if (!this.sfxEnabled) return;
    this.playTone(460, 0.09, 'triangle', 0.065 * this.masterVolume);
    this.playTone(698.46, 0.13, 'sine', 0.075 * this.masterVolume, 0.045);
  }

  public playEffectResolve(): void {
    if (!this.sfxEnabled) return;
    this.playTone(587.33, 0.14, 'sine', 0.085 * this.masterVolume);
    this.playTone(880, 0.2, 'triangle', 0.075 * this.masterVolume, 0.055);
  }

  public playTurnStart(): void {
    if (!this.sfxEnabled) return;
    this.playTone(440, 0.16, 'sine', 0.08 * this.masterVolume);
    this.playTone(659.25, 0.22, 'triangle', 0.085 * this.masterVolume, 0.07);
  }

  public playCardPlay(): void {
    if (!this.sfxEnabled) return;
    this.playTone(392, 0.12, 'triangle', 0.11 * this.masterVolume);
    this.playTone(523.25, 0.16, 'sine', 0.09 * this.masterVolume, 0.05);
  }

  public playContactClash(): void {
    if (!this.sfxEnabled) return;
    this.playTone(196, 0.16, 'sawtooth', 0.08 * this.masterVolume);
    this.playTone(293.66, 0.18, 'triangle', 0.095 * this.masterVolume, 0.035);
    this.playTone(440, 0.14, 'sine', 0.06 * this.masterVolume, 0.07);
  }

  public playImpactHit(wonClash: boolean): void {
    if (!this.sfxEnabled) return;
    if (wonClash) {
      this.playTone(329.63, 0.12, 'triangle', 0.09 * this.masterVolume);
      this.playTone(659.25, 0.2, 'sine', 0.085 * this.masterVolume, 0.045);
    } else {
      this.playTone(174.61, 0.16, 'triangle', 0.085 * this.masterVolume);
      this.playTone(130.81, 0.22, 'sine', 0.08 * this.masterVolume, 0.05);
    }
  }

  public playAbilityPulse(): void {
    if (!this.sfxEnabled) return;
    this.playTone(659.25, 0.11, 'sine', 0.07 * this.masterVolume);
    this.playTone(987.77, 0.18, 'triangle', 0.065 * this.masterVolume, 0.04);
  }

  public playCardRetire(): void {
    if (!this.sfxEnabled) return;
    this.playTone(392, 0.14, 'sine', 0.06 * this.masterVolume);
    this.playTone(261.63, 0.2, 'triangle', 0.055 * this.masterVolume, 0.05);
  }

  public playStoryPromote(): void {
    if (!this.sfxEnabled) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone(f, 0.28, 'sine', 0.1 * this.masterVolume, idx * 0.07);
    });
  }

  public playPackOpen(hasSpecialFoil: boolean): void {
    if (!this.sfxEnabled) return;
    const notes = hasSpecialFoil ? [440, 554.37, 659.25, 880, 1108.73] : [392, 493.88, 587.33];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.3, 'triangle', 0.11 * this.masterVolume, idx * 0.065);
    });
  }

  public playDiceRoll(): void {
    if (!this.sfxEnabled) return;
    [320, 440, 560, 680].forEach((f, idx) => {
      this.playTone(f, 0.08, 'triangle', 0.08 * this.masterVolume, idx * 0.055);
    });
  }

  public playVictory(): void {
    if (!this.sfxEnabled) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
      this.playTone(f, 0.42, 'triangle', 0.12 * this.masterVolume, idx * 0.09);
    });
  }

  public playDefeat(): void {
    if (!this.sfxEnabled) return;
    [392, 349.23, 293.66, 220].forEach((f, idx) => {
      this.playTone(f, 0.38, 'sine', 0.09 * this.masterVolume, idx * 0.11);
    });
  }

  public playPageTurn(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.14;
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.55;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + dur * 0.65);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.095 * this.masterVolume), now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  public playBinderOpen(): void {
    if (!this.sfxEnabled) return;
    this.playPageTurn();
    this.playTone(523.25, 0.14, 'sine', 0.055 * this.masterVolume, 0.04);
    this.playTone(783.99, 0.18, 'triangle', 0.05 * this.masterVolume, 0.085);
  }
}

export const soundEngine = new SoundEngine();

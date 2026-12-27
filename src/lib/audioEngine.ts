import type { MetronomeConfig, TimeSignature } from '../types';
import { frequencyToPitch, type DetectedPitch } from './musicTheory';

export interface BeatTickEvent {
  beatIndex: number; // 0-based beat in bar
  beatsPerBar: number;
  subIndex: number; // 0-based subdivision in beat
  barNumber: number; // 1-based bar counter
  isMutedGap: boolean;
  bpm: number;
}

function getBeatsPerBar(ts: TimeSignature): number {
  if (ts === '3/4') return 3;
  if (ts === '6/8') return 6;
  return 4;
}

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Metronome scheduler state
  private isPlaying = false;
  private timerId: number | null = null;
  private nextNoteTime = 0;
  private currentBeat = 0;
  private currentSub = 0;
  private currentBar = 1;
  private config: MetronomeConfig;
  private onBeat?: (evt: BeatTickEvent) => void;
  private onAutoBpmChange?: (newBpm: number) => void;

  // Mic tuner state
  private micStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micRafId: number | null = null;

  constructor() {
    this.config = {
      bpm: 80,
      timeSignature: '4/4',
      subdivision: 1,
      pattern: 'click',
      volume: 0.75,
      accentFirstBeat: true,
      speedTrainer: { enabled: false, stepBpm: 2, everyBars: 4, maxBpm: 120 },
      gapClick: { enabled: false, playBars: 3, muteBars: 1 },
    };
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, sampleRate * 0.5, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public updateConfig(next: MetronomeConfig) {
    this.config = next;
  }

  public setCallbacks(
    onBeat: (evt: BeatTickEvent) => void,
    onAutoBpmChange: (newBpm: number) => void,
  ) {
    this.onBeat = onBeat;
    this.onAutoBpmChange = onAutoBpmChange;
  }

  public startMetronome(config: MetronomeConfig) {
    this.config = config;
    const ctx = this.ensureContext();
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.currentBeat = 0;
    this.currentSub = 0;
    this.currentBar = 1;
    this.nextNoteTime = ctx.currentTime + 0.05;

    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  public stopMetronome() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private isBarMuted(barNumber: number): boolean {
    const gap = this.config.gapClick;
    if (!gap.enabled) return false;
    const cycle = Math.max(1, gap.playBars) + Math.max(1, gap.muteBars);
    const pos = (barNumber - 1) % cycle;
    return pos >= Math.max(1, gap.playBars);
  }

  private scheduler() {
    if (!this.ctx || !this.isPlaying) return;
    const scheduleAheadTime = 0.1;

    while (this.nextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
      this.scheduleStep(this.nextNoteTime);
      this.advanceStep();
    }
  }

  private scheduleStep(time: number) {
    const ctx = this.ctx;
    if (!ctx) return;

    const beatsPerBar = getBeatsPerBar(this.config.timeSignature);
    const muted = this.isBarMuted(this.currentBar);
    const beatIdx = this.currentBeat;
    const subIdx = this.currentSub;
    const barNum = this.currentBar;
    const activeBpm = this.config.bpm;

    if (!muted && this.config.volume > 0.001) {
      const vol = this.config.volume;
      if (this.config.pattern === 'click') {
        this.triggerClick(ctx, time, beatIdx, subIdx, vol);
      } else {
        this.triggerDrumGroove(ctx, time, beatIdx, subIdx, beatsPerBar, vol);
      }
    }

    const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
    window.setTimeout(() => {
      if (!this.isPlaying) return;
      this.onBeat?.({
        beatIndex: beatIdx,
        beatsPerBar,
        subIndex: subIdx,
        barNumber: barNum,
        isMutedGap: muted,
        bpm: activeBpm,
      });
    }, delayMs);
  }

  private advanceStep() {
    const effectiveSub = this.getEffectiveSubdivision();
    const secondsPerBeat = 60.0 / this.config.bpm;
    const stepDuration =
      this.config.timeSignature === '6/8' ? (secondsPerBeat * 0.5) / effectiveSub : secondsPerBeat / effectiveSub;

    this.nextNoteTime += stepDuration;
    this.currentSub += 1;

    if (this.currentSub >= effectiveSub) {
      this.currentSub = 0;
      this.currentBeat += 1;

      const beatsPerBar = getBeatsPerBar(this.config.timeSignature);
      if (this.currentBeat >= beatsPerBar) {
        this.currentBeat = 0;
        this.currentBar += 1;

        const st = this.config.speedTrainer;
        if (
          st.enabled &&
          st.everyBars > 0 &&
          (this.currentBar - 1) % st.everyBars === 0 &&
          this.config.bpm < st.maxBpm
        ) {
          const nextBpm = Math.min(st.maxBpm, this.config.bpm + st.stepBpm);
          this.config = { ...this.config, bpm: nextBpm };
          this.onAutoBpmChange?.(nextBpm);
        }
      }
    }
  }

  private getEffectiveSubdivision(): number {
    if (this.config.pattern === 'rock') return Math.max(2, this.config.subdivision);
    if (this.config.pattern === 'funk') return 4;
    if (this.config.pattern === 'blues') return 3;
    return this.config.subdivision;
  }

  private triggerClick(ctx: AudioContext, time: number, beatIdx: number, subIdx: number, vol: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const isDownbeat = beatIdx === 0 && subIdx === 0 && this.config.accentFirstBeat;
    const isMainBeat = subIdx === 0;

    osc.type = isDownbeat ? 'triangle' : 'sine';
    const freq = isDownbeat ? 1380 : isMainBeat ? 920 : 640;
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, time + 0.032);

    const amp = (isDownbeat ? 0.85 : isMainBeat ? 0.56 : 0.28) * vol;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(amp, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.042);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.048);
  }

  private triggerDrumGroove(
    ctx: AudioContext,
    time: number,
    beatIdx: number,
    subIdx: number,
    beatsPerBar: number,
    vol: number,
  ) {
    const pat = this.config.pattern;

    if (pat === 'rock') {
      // Hi-hat on 8th notes
      if (subIdx === 0 || subIdx === 1) {
        this.triggerHiHat(ctx, time, (beatIdx === 0 && subIdx === 0 ? 0.42 : 0.25) * vol);
      }
      // Kick on 1 & 3 (or 1 for 3/4)
      if (subIdx === 0 && (beatIdx === 0 || (beatsPerBar >= 4 && beatIdx === 2))) {
        this.triggerKick(ctx, time, 0.9 * vol);
      }
      // Snare on 2 & 4 (or 3 for 3/4, 4 for 6/8)
      if (
        subIdx === 0 &&
        ((beatsPerBar === 4 && (beatIdx === 1 || beatIdx === 3)) ||
          (beatsPerBar === 3 && beatIdx === 2) ||
          (beatsPerBar === 6 && beatIdx === 3))
      ) {
        this.triggerSnare(ctx, time, 0.72 * vol);
      }
      return;
    }

    if (pat === 'funk') {
      // 16th hi-hats with groove accents
      this.triggerHiHat(ctx, time, (subIdx === 0 ? 0.34 : subIdx === 2 ? 0.22 : 0.13) * vol);
      // Syncopated kick
      const kickHit =
        (beatIdx === 0 && subIdx === 0) ||
        (beatIdx === 1 && subIdx === 3) ||
        (beatIdx === 2 && subIdx === 2);
      if (kickHit) {
        this.triggerKick(ctx, time, 0.88 * vol);
      }
      // Crisp snare on 2 & 4
      if (subIdx === 0 && (beatIdx === 1 || beatIdx === 3)) {
        this.triggerSnare(ctx, time, 0.75 * vol);
      }
      return;
    }

    if (pat === 'blues') {
      // Shuffle triplet ride/hi-hat: hit on 0 and 2 of each triplet
      if (subIdx === 0 || subIdx === 2) {
        this.triggerHiHat(ctx, time, (subIdx === 0 ? 0.34 : 0.2) * vol);
      }
      if (subIdx === 0 && (beatIdx === 0 || beatIdx === 2)) {
        this.triggerKick(ctx, time, 0.85 * vol);
      }
      if (subIdx === 0 && (beatIdx === 1 || beatIdx === 3)) {
        this.triggerSnare(ctx, time, 0.68 * vol);
      }
    }
  }

  private triggerKick(ctx: AudioContext, time: number, amp: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.095);

    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.17);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  private triggerSnare(ctx: AudioContext, time: number, amp: number) {
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1850, time);
      filter.Q.setValueAtTime(0.9, time);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(amp * 0.75, time);
      nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(time);
      noise.stop(time + 0.13);
    }

    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.05);
    bGain.gain.setValueAtTime(amp * 0.45, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);

    body.connect(bGain);
    bGain.connect(ctx.destination);
    body.start(time);
    body.stop(time + 0.08);
  }

  private triggerHiHat(ctx: AudioContext, time: number, amp: number) {
    if (!this.noiseBuffer) return;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7200, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.042);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(time);
    noise.stop(time + 0.048);
  }

  /** Warm electric-guitar-like plucked tone for fretboard & reference tuner */
  public playGuitarTone(frequency: number, duration = 1.6) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(frequency, now);
    osc2.frequency.setValueAtTime(frequency * 2, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4200, frequency * 7), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(380, frequency * 1.9), now + duration * 0.85);
    filter.Q.setValueAtTime(1.4, now);

    const osc1Gain = ctx.createGain();
    const osc2Gain = ctx.createGain();
    osc1Gain.gain.setValueAtTime(0.32, now);
    osc2Gain.gain.setValueAtTime(0.11, now);

    const master = ctx.createGain();
    const level = Math.max(0.2, this.config.volume);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.5 * level, now + 0.008);
    master.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc1.connect(osc1Gain);
    osc2.connect(osc2Gain);
    osc1Gain.connect(filter);
    osc2Gain.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.03);
    osc2.stop(now + duration + 0.03);
  }

  /** Start browser microphone pitch detection for chromatic tuner */
  public async startMicTuner(onPitch: (pitch: DetectedPitch | null, rms: number) => void): Promise<void> {
    this.stopMicTuner();
    const ctx = this.ensureContext();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.micStream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.micSource.connect(this.analyser);

    const buffer = new Float32Array(this.analyser.fftSize);
    const sampleRate = ctx.sampleRate;

    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getFloatTimeDomainData(buffer);
      const { frequency, rms } = detectPitchAutocorrelation(buffer, sampleRate);
      if (frequency && frequency >= 65 && frequency <= 1400) {
        onPitch(frequencyToPitch(frequency), rms);
      } else {
        onPitch(null, rms);
      }
      this.micRafId = window.requestAnimationFrame(tick);
    };

    this.micRafId = window.requestAnimationFrame(tick);
  }

  public stopMicTuner() {
    if (this.micRafId !== null) {
      window.cancelAnimationFrame(this.micRafId);
      this.micRafId = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    this.analyser = null;
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }
}

function detectPitchAutocorrelation(
  buf: Float32Array,
  sampleRate: number,
): { frequency: number | null; rms: number } {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) {
    rms += buf[i] * buf[i];
  }
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.012) {
    return { frequency: null, rms };
  }

  // Trim quiet leading/trailing edges for cleaner correlation
  let r1 = 0;
  let r2 = buf.length - 1;
  const threshold = 0.2;
  for (let i = 0; i < buf.length / 2; i++) {
    if (Math.abs(buf[i]) < threshold) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < buf.length / 2; i++) {
    if (Math.abs(buf[buf.length - i]) < threshold) {
      r2 = buf.length - i;
      break;
    }
  }

  const sliced = buf.subarray(r1, r2);
  const size = sliced.length;
  if (size < 64) return { frequency: null, rms };

  const minLag = Math.floor(sampleRate / 1400);
  const maxLag = Math.min(size - 1, Math.floor(sampleRate / 65));

  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < size - lag; i++) {
      sum += sliced[i] * sliced[i + lag];
    }
    corr[lag] = sum;
  }

  // Find first dip then global maximum
  let d = minLag;
  while (d + 1 <= maxLag && corr[d] > corr[d + 1]) {
    d++;
  }

  let bestLag = -1;
  let maxVal = -Infinity;
  for (let lag = d; lag <= maxLag; lag++) {
    if (corr[lag] > maxVal) {
      maxVal = corr[lag];
      bestLag = lag;
    }
  }

  if (bestLag <= minLag || bestLag >= maxLag || maxVal <= 0) {
    return { frequency: null, rms };
  }

  // Parabolic interpolation around bestLag
  const x1 = corr[bestLag - 1];
  const x2 = corr[bestLag];
  const x3 = corr[bestLag + 1];
  const denom = 2 * x2 - x1 - x3;
  const shift = denom !== 0 ? (x3 - x1) / (2 * denom) : 0;

  return {
    frequency: sampleRate / (bestLag + shift),
    rms,
  };
}

export const audioEngine = new StudioAudioEngine();

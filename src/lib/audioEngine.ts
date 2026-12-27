import type { MetronomeConfig } from '../types';
import { DEFAULT_METRONOME, getBeatsPerBar } from './defaults';
import { frequencyToPitch, type DetectedPitch } from './musicTheory';
import { GuitarPitchDetector } from './pitchDetector';

export interface BeatTickEvent {
  beatIndex: number;
  beatsPerBar: number;
  subIndex: number;
  barNumber: number;
  isMutedGap: boolean;
  bpm: number;
}

const RESYNC_LAG_SECONDS = 0.15;
const MIC_ANALYSIS_INTERVAL_MS = 60; // ~16 Hz keeps main thread light

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private metronomeBus: GainNode | null = null;

  // Metronome scheduler state
  private isPlaying = false;
  private sessionId = 0;
  private timerId: number | null = null;
  private pendingBeatTimers = new Set<number>();
  private nextNoteTime = 0;
  private currentBeat = 0;
  private currentSub = 0;
  private currentBar = 1;
  private config: MetronomeConfig = { ...DEFAULT_METRONOME };
  private onBeat?: (evt: BeatTickEvent) => void;
  private onAutoBpmChange?: (newBpm: number) => void;

  // Mic tuner state
  private micSessionId = 0;
  private micStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micRafId: number | null = null;
  private pitchDetector = new GuitarPitchDetector();

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, Math.floor(sampleRate * 0.5), sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  private createFreshMetronomeBus(ctx: AudioContext): GainNode {
    if (this.metronomeBus) {
      this.metronomeBus.disconnect();
    }
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1, ctx.currentTime);
    bus.connect(ctx.destination);
    this.metronomeBus = bus;
    return bus;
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

    this.sessionId += 1;
    this.isPlaying = true;
    this.currentBeat = 0;
    this.currentSub = 0;
    this.currentBar = 1;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.createFreshMetronomeBus(ctx);

    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  public stopMetronome() {
    this.sessionId += 1;
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    for (const tid of this.pendingBeatTimers) {
      window.clearTimeout(tid);
    }
    this.pendingBeatTimers.clear();

    if (this.metronomeBus && this.ctx) {
      this.metronomeBus.gain.setValueAtTime(0, this.ctx.currentTime);
      this.metronomeBus.disconnect();
      this.metronomeBus = null;
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getEffectiveSubdivision(): number {
    if (this.config.pattern === 'rock') return 2;
    if (this.config.pattern === 'funk') return 4;
    if (this.config.pattern === 'blues') return 3;
    return this.config.subdivision;
  }

  private isBarMuted(barNumber: number): boolean {
    const gap = this.config.gapClick;
    if (!gap.enabled) return false;
    const playBars = Math.max(1, Number.isFinite(gap.playBars) ? gap.playBars : 1);
    const muteBars = Math.max(1, Number.isFinite(gap.muteBars) ? gap.muteBars : 1);
    const pos = (barNumber - 1) % (playBars + muteBars);
    return pos >= playBars;
  }

  public scheduler() {
    if (!this.ctx || !this.isPlaying) return;
    const now = this.ctx.currentTime;

    // Resync after background tab throttling or OS sleep to avoid bursting queued beats
    if (this.nextNoteTime < now - RESYNC_LAG_SECONDS) {
      this.nextNoteTime = now + 0.05;
    }

    const scheduleAheadTime = 0.1;
    while (this.nextNoteTime < now + scheduleAheadTime) {
      this.scheduleStep(this.nextNoteTime);
      this.advanceStep();
    }
  }

  private scheduleStep(time: number) {
    const ctx = this.ctx;
    const bus = this.metronomeBus;
    if (!ctx || !bus) return;

    const beatsPerBar = getBeatsPerBar(this.config.timeSignature);
    const muted = this.isBarMuted(this.currentBar);
    const beatIdx = this.currentBeat;
    const subIdx = this.currentSub;
    const barNum = this.currentBar;
    const activeBpm = this.config.bpm;
    const activeSession = this.sessionId;

    if (!muted && this.config.volume > 0.001) {
      const vol = this.config.volume;
      if (this.config.pattern === 'click') {
        this.triggerClick(ctx, bus, time, beatIdx, subIdx, vol);
      } else {
        this.triggerDrumGroove(ctx, bus, time, beatIdx, subIdx, beatsPerBar, vol);
      }
    }

    const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
    const tid = window.setTimeout(() => {
      this.pendingBeatTimers.delete(tid);
      if (!this.isPlaying || this.sessionId !== activeSession) return;
      this.onBeat?.({
        beatIndex: beatIdx,
        beatsPerBar,
        subIndex: subIdx,
        barNumber: barNum,
        isMutedGap: muted,
        bpm: activeBpm,
      });
    }, delayMs);
    this.pendingBeatTimers.add(tid);
  }

  private advanceStep() {
    const effectiveSub = this.getEffectiveSubdivision();
    const safeBpm = Math.max(40, Math.min(240, Number.isFinite(this.config.bpm) ? this.config.bpm : 80));
    const secondsPerBeat = 60.0 / safeBpm;
    const stepDuration =
      this.config.timeSignature === '6/8'
        ? (secondsPerBeat * 0.5) / effectiveSub
        : secondsPerBeat / effectiveSub;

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
        const everyBars = Math.max(1, Number.isFinite(st.everyBars) ? st.everyBars : 4);
        const stepBpm = Math.max(1, Number.isFinite(st.stepBpm) ? st.stepBpm : 2);
        const maxBpm = Math.min(240, Number.isFinite(st.maxBpm) ? st.maxBpm : 120);

        if (st.enabled && (this.currentBar - 1) % everyBars === 0 && this.config.bpm < maxBpm) {
          const nextBpm = Math.min(maxBpm, this.config.bpm + stepBpm);
          this.config = { ...this.config, bpm: nextBpm };
          this.onAutoBpmChange?.(nextBpm);
        }
      }
    }
  }

  private triggerClick(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    beatIdx: number,
    subIdx: number,
    vol: number,
  ) {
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
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.048);
  }

  private triggerDrumGroove(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    beatIdx: number,
    subIdx: number,
    beatsPerBar: number,
    vol: number,
  ) {
    const pat = this.config.pattern;

    if (pat === 'rock') {
      this.triggerHiHat(ctx, dest, time, (beatIdx === 0 && subIdx === 0 ? 0.42 : 0.25) * vol);
      if (subIdx === 0 && (beatIdx === 0 || (beatsPerBar >= 4 && beatIdx === 2))) {
        this.triggerKick(ctx, dest, time, 0.9 * vol);
      }
      if (
        subIdx === 0 &&
        ((beatsPerBar === 4 && (beatIdx === 1 || beatIdx === 3)) ||
          (beatsPerBar === 3 && beatIdx === 2) ||
          (beatsPerBar === 6 && beatIdx === 3))
      ) {
        this.triggerSnare(ctx, dest, time, 0.72 * vol);
      }
      return;
    }

    if (pat === 'funk') {
      this.triggerHiHat(ctx, dest, time, (subIdx === 0 ? 0.34 : subIdx === 2 ? 0.22 : 0.13) * vol);
      const kickHit =
        (beatIdx === 0 && subIdx === 0) ||
        (beatIdx === 1 && subIdx === 3) ||
        (beatIdx === 2 && subIdx === 2);
      if (kickHit) {
        this.triggerKick(ctx, dest, time, 0.88 * vol);
      }
      if (subIdx === 0 && (beatIdx === 1 || beatIdx === 3)) {
        this.triggerSnare(ctx, dest, time, 0.75 * vol);
      }
      return;
    }

    if (pat === 'blues') {
      if (subIdx === 0 || subIdx === 2) {
        this.triggerHiHat(ctx, dest, time, (subIdx === 0 ? 0.34 : 0.2) * vol);
      }
      if (subIdx === 0 && (beatIdx === 0 || beatIdx === 2)) {
        this.triggerKick(ctx, dest, time, 0.85 * vol);
      }
      if (subIdx === 0 && (beatIdx === 1 || beatIdx === 3)) {
        this.triggerSnare(ctx, dest, time, 0.68 * vol);
      }
    }
  }

  private triggerKick(ctx: AudioContext, dest: AudioNode, time: number, amp: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.095);

    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.17);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  private triggerSnare(ctx: AudioContext, dest: AudioNode, time: number, amp: number) {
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
      nGain.connect(dest);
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
    bGain.connect(dest);
    body.start(time);
    body.stop(time + 0.08);
  }

  private triggerHiHat(ctx: AudioContext, dest: AudioNode, time: number, amp: number) {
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
    gain.connect(dest);
    noise.start(time);
    noise.stop(time + 0.048);
  }

  /** Warm electric-guitar-like plucked tone for fretboard & reference tuner; respects 0% mute */
  public playGuitarTone(frequency: number, duration = 1.6) {
    if (this.config.volume <= 0.001) return;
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
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.5 * this.config.volume, now + 0.008);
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

  /** Start browser microphone pitch detection with cancellation token & ~16Hz throttling */
  public async startMicTuner(onPitch: (pitch: DetectedPitch | null, rms: number) => void): Promise<void> {
    this.stopMicTuner();
    const currentMicSession = this.micSessionId;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new Error('当前浏览器环境不支持麦克风采集（需 localhost 或 HTTPS 环境）。');
    }

    const ctx = this.ensureContext();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    // If stopMicTuner() was called while user was clicking Allow, release mic immediately
    if (this.micSessionId !== currentMicSession) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.micStream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.micSource.connect(this.analyser);

    const buffer = new Float32Array(this.analyser.fftSize);
    const sampleRate = ctx.sampleRate;
    let lastAnalyzeMs = 0;

    const tick = (nowMs: number) => {
      if (!this.analyser || this.micSessionId !== currentMicSession) return;
      if (nowMs - lastAnalyzeMs >= MIC_ANALYSIS_INTERVAL_MS) {
        lastAnalyzeMs = nowMs;
        this.analyser.getFloatTimeDomainData(buffer);
        const { frequency, rms } = this.pitchDetector.detect(buffer, sampleRate);
        if (frequency && frequency >= 65 && frequency <= 1400) {
          onPitch(frequencyToPitch(frequency), rms);
        } else {
          onPitch(null, rms);
        }
      }
      this.micRafId = window.requestAnimationFrame(tick);
    };

    this.micRafId = window.requestAnimationFrame(tick);
  }

  public stopMicTuner() {
    this.micSessionId += 1;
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

export const audioEngine = new StudioAudioEngine();

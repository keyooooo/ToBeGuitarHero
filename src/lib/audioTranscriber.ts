import type { DetectedNote } from './tabMapper';

export const BASIC_PITCH_SAMPLE_RATE = 22050;
export const MAX_TRANSCRIBE_SECONDS = 30;
export const MIN_TRANSCRIBE_SECONDS = 0.25;

// Guitar fundamental frequency envelope: ~70 Hz (C#2, covers Drop D / D Standard / FACGCE)
// to ~1400 Hz (F6, covers up to 22nd+ fret on 1st string).
const GUITAR_MIN_FREQ_HZ = 70;
const GUITAR_MAX_FREQ_HZ = 1400;

export function buildBasicPitchModelUrl(baseUrl: string = '/'): string {
  const normalized = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalized}models/basic-pitch/model.json`;
}

export interface TranscribeProgress {
  stage: 'resampling' | 'loading-model' | 'inferring' | 'decoding';
  percent: number; // 0..100
}

export interface TranscribeOptions {
  startSec: number;
  endSec: number;
  onProgress?: (progress: TranscribeProgress) => void;
  signal?: AbortSignal;
}

type BasicPitchModule = typeof import('@spotify/basic-pitch');

let cachedModulePromise: Promise<BasicPitchModule> | null = null;
let cachedModelUrl: string | null = null;
let cachedInstance: InstanceType<BasicPitchModule['BasicPitch']> | null = null;

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('已取消识别', 'AbortError');
  }
}

/**
 * Slice [startSec, endSec] from any AudioBuffer, downmix to mono, and resample to 22,050 Hz
 * using browser-native OfflineAudioContext anti-aliased resampling.
 */
async function resampleSegmentToMono22k(
  audioBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
): Promise<Float32Array> {
  const safeStart = Math.max(0, Math.min(audioBuffer.duration, startSec));
  const safeEnd = Math.max(safeStart, Math.min(audioBuffer.duration, endSec));
  const duration = safeEnd - safeStart;

  if (duration < MIN_TRANSCRIBE_SECONDS) {
    throw new Error(`框选片段过短（不足 ${MIN_TRANSCRIBE_SECONDS} 秒），请拉宽选区再识别。`);
  }
  if (duration > MAX_TRANSCRIBE_SECONDS + 0.05) {
    throw new Error(`单次 AI 识别最长支持 ${MAX_TRANSCRIBE_SECONDS} 秒，请在波形上框选 4–8 小节再试。`);
  }

  const targetLength = Math.max(1, Math.ceil(duration * BASIC_PITCH_SAMPLE_RATE));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (!OfflineCtx) {
    throw new Error('当前浏览器不支持 OfflineAudioContext 音频重采样。');
  }

  const offline = new OfflineCtx(1, targetLength, BASIC_PITCH_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offline.destination);
  source.start(0, safeStart, duration);

  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Lazily loads Spotify Basic Pitch (and TF.js) on demand and transcribes a selected
 * audio segment into raw MIDI note events.
 */
export async function transcribeAudioSegment(
  audioBuffer: AudioBuffer,
  options: TranscribeOptions,
): Promise<DetectedNote[]> {
  const { startSec, endSec, onProgress, signal } = options;
  throwIfAborted(signal);

  onProgress?.({ stage: 'resampling', percent: 8 });
  const mono22k = await resampleSegmentToMono22k(audioBuffer, startSec, endSec);
  throwIfAborted(signal);

  // Guard against silence so Basic Pitch's getInferredOnsets never divides 0/0 -> NaN
  if (computeRms(mono22k) < 0.0005) {
    return [];
  }

  onProgress?.({ stage: 'loading-model', percent: 18 });
  if (!cachedModulePromise) {
    cachedModulePromise = import('@spotify/basic-pitch');
  }
  const mod = await cachedModulePromise;
  throwIfAborted(signal);

  const modelUrl = buildBasicPitchModelUrl(import.meta.env.BASE_URL || '/');
  if (!cachedInstance || cachedModelUrl !== modelUrl) {
    cachedInstance = new mod.BasicPitch(modelUrl);
    cachedModelUrl = modelUrl;
  }

  // Ensure model weights finish loading before evaluating frames
  await cachedInstance.model;
  throwIfAborted(signal);

  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];

  await cachedInstance.evaluateModel(
    mono22k,
    (f: number[][], o: number[][], c: number[][]) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (pct: number) => {
      const clamped = Math.max(0, Math.min(1, pct));
      onProgress?.({
        stage: 'inferring',
        percent: Math.round(25 + clamped * 65),
      });
    },
  );
  throwIfAborted(signal);

  if (frames.length === 0 || onsets.length === 0) {
    return [];
  }

  onProgress?.({ stage: 'decoding', percent: 94 });
  const rawNoteEvents = mod.outputToNotesPoly(
    frames,
    onsets,
    0.42, // onsetThresh: balanced for guitar pick attack
    0.28, // frameThresh: permissive so user can refine via sensitivity slider without re-running
    4,    // minNoteLen in frames (~46ms)
    true, // inferOnsets
    GUITAR_MAX_FREQ_HZ,
    GUITAR_MIN_FREQ_HZ,
    true, // melodiaTrick
  );

  const timedNotes = mod.noteFramesToTime(rawNoteEvents);
  onProgress?.({ stage: 'decoding', percent: 100 });

  return timedNotes
    .filter(
      (n) =>
        Number.isFinite(n.startTimeSeconds) &&
        Number.isFinite(n.durationSeconds) &&
        Number.isFinite(n.pitchMidi) &&
        Number.isFinite(n.amplitude),
    )
    .map((n) => ({
      startTime: Math.max(0, n.startTimeSeconds),
      duration: Math.max(0.02, n.durationSeconds),
      pitchMidi: Math.round(n.pitchMidi),
      amplitude: Math.max(0, Math.min(1, n.amplitude)),
    }))
    .sort((a, b) => a.startTime - b.startTime);
}

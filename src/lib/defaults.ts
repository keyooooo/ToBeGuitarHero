import type {
  AiSettings,
  DailyJournalEntry,
  GuitarRiff,
  MetronomeConfig,
  PracticeDrill,
  TimeSignature,
} from '../types';
import { TUNING_PRESETS } from './musicTheory';

export const BPM_MIN = 40;
export const BPM_MAX = 240;
export const MAX_DRILL_MINUTES = 180;

export const VALID_DRILL_CATEGORIES = new Set<PracticeDrill['category']>([
  'technique',
  'rhythm',
  'theory',
  'song',
]);

export const VALID_TUNING_IDS = new Set(TUNING_PRESETS.map((t) => t.id));

export const DEFAULT_KIMI_BASE_URL = 'https://api.moonshot.cn/v1';
export const DEFAULT_KIMI_MODEL = 'kimi-k2.6';
export const DEFAULT_KIMI_VISION_MODEL = 'kimi-k3.1-pro';

export const DEFAULT_DRILLS: PracticeDrill[] = [
  {
    id: 'drill-spider',
    title: '半音爬格子与交替拨弦 (1-2-3-4)',
    category: 'technique',
    targetMinutes: 5,
    currentBpm: 72,
    targetBpm: 96,
    notes: '左手贴近品丝、手腕放松，右手严格下上交替拨弦。',
  },
  {
    id: 'drill-palm-mute',
    title: '右手闷音八分音符与切分节奏',
    category: 'rhythm',
    targetMinutes: 5,
    currentBpm: 80,
    targetBpm: 110,
    notes: '配合摇滚鼓点，注意第 2、4 拍军鼓咬合与干净制音。',
  },
  {
    id: 'drill-pentatonic',
    title: 'A 小调五声音阶第 1 把位往返',
    category: 'theory',
    targetMinutes: 5,
    currentBpm: 70,
    targetBpm: 95,
    notes: '一边弹一边默念根音 A 的位置（6弦5品、4弦7品、1弦5品）。',
  },
  {
    id: 'drill-riff',
    title: '目标曲目片段降速循环',
    category: 'song',
    targetMinutes: 10,
    currentBpm: 68,
    targetBpm: 100,
    notes: '先在 70% 速度弹稳 4 遍无失误，再每次 +4 BPM。',
  },
];

export const DEFAULT_RIFFS: GuitarRiff[] = [
  {
    id: 'riff-am-pentatonic',
    title: 'A 小调五声音阶第 1 把位上行',
    style: '基本功 / 摇滚',
    tuningId: 'standard',
    bpm: 78,
    alphaTex: '5.6.8 8.6.8 5.5.8 7.5.8 5.4.8 7.4.8 5.3.8 7.3.8 | 5.2.8 8.2.8 5.1.8 8.1.8 5.1.2 |',
    notes: '严格下上交替拨弦，切换双谱对照可以顺手熟悉高音谱表音位。',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
  {
    id: 'riff-midwest-twinkle',
    title: 'FACGCE 情绪摇滚空弦分解 (Fmaj9 → Am7)',
    style: 'Midwest Emo',
    tuningId: 'facgce',
    bpm: 112,
    alphaTex: '0.6.8 3.5.8 0.4.8 0.3.8 0.2.8 0.1.8 0.2.8 0.3.8 | 4.6.8 3.5.8 0.4.8 0.3.8 2.2.8 0.1.8 0.2.8 0.3.8 |',
    notes: '保持清音音色与轻度混响，让高音 C/E 空弦自然延音叠加。',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
];

export const DEFAULT_METRONOME: MetronomeConfig = {
  bpm: 80,
  timeSignature: '4/4',
  subdivision: 1,
  pattern: 'rock',
  volume: 0.75,
  accentFirstBeat: true,
  visualLatencyMs: 0,
  outputDeviceId: '',
  speedTrainer: {
    enabled: false,
    stepBpm: 2,
    everyBars: 4,
    maxBpm: 120,
  },
  gapClick: {
    enabled: false,
    playBars: 3,
    muteBars: 1,
  },
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
  baseUrl: DEFAULT_KIMI_BASE_URL,
  apiKey: '',
  model: DEFAULT_KIMI_MODEL,
  visionModel: DEFAULT_KIMI_VISION_MODEL,
  reasoningEffort: 'default',
  useProxy: true,
  playerProfile:
    '一年半没弹电吉他，正在重新捡起基本功、节奏和实用乐理。请用通俗直白的中文讲解，尽量结合吉他指板品格和实际弹奏动作，少堆砌枯燥术语。',
};

export const AI_PROVIDER_PRESETS = [
  {
    label: 'Kimi (国内 Moonshot)',
    baseUrl: DEFAULT_KIMI_BASE_URL,
    model: DEFAULT_KIMI_MODEL,
    visionModel: DEFAULT_KIMI_VISION_MODEL,
    useProxy: true,
  },
  {
    label: 'Kimi (国际 .ai)',
    baseUrl: 'https://api.moonshot.ai/v1',
    model: DEFAULT_KIMI_MODEL,
    visionModel: DEFAULT_KIMI_VISION_MODEL,
    useProxy: true,
  },
  {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    visionModel: 'deepseek-chat',
    useProxy: true,
  },
  {
    label: '本地 Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
    visionModel: 'llama3.2-vision',
    useProxy: true,
  },
] as const;

export function getBeatsPerBar(ts: TimeSignature): number {
  if (ts === '3/4') return 3;
  if (ts === '6/8') return 6;
  return 4;
}

export function clampBpm(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_METRONOME.bpm;
  return Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(value)));
}

export function parseClampedInt(raw: string, min: number, max: number, fallback: number): number {
  if (!raw.trim()) return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

const DATE_KEY_FORMAT_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates both YYYY-MM-DD syntax and real calendar date existence (rejects 2026-99-99 / 2026-02-30). */
export function isValidDateKey(raw: string): boolean {
  if (!DATE_KEY_FORMAT_RE.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

export function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function createEmptyJournal(date: string): DailyJournalEntry {
  return {
    date,
    totalMinutes: 0,
    completions: [],
    markdown: '',
    tabLinks: [],
    updatedAt: new Date().toISOString(),
  };
}

/** SSOT normalization for a practice drill (shared by storage backup import and AI proposals). */
export function normalizeDrillPayload(raw: unknown): Omit<PracticeDrill, 'id'> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  const category = VALID_DRILL_CATEGORIES.has(obj.category as PracticeDrill['category'])
    ? (obj.category as PracticeDrill['category'])
    : 'technique';
  const currentBpm = typeof obj.currentBpm === 'number' ? clampBpm(obj.currentBpm) : 76;
  const targetBpm =
    typeof obj.targetBpm === 'number' ? clampBpm(obj.targetBpm) : Math.min(BPM_MAX, currentBpm + 20);
  const targetMinutes =
    typeof obj.targetMinutes === 'number' && Number.isFinite(obj.targetMinutes)
      ? Math.max(1, Math.min(MAX_DRILL_MINUTES, Math.round(obj.targetMinutes)))
      : 5;
  return {
    title: obj.title.trim(),
    category,
    targetMinutes,
    currentBpm,
    targetBpm,
    notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
  };
}

/** SSOT normalization for a guitar riff (shared by storage backup import and AI proposals). */
export function normalizeRiffPayload(
  raw: unknown,
): Omit<GuitarRiff, 'id' | 'createdAt' | 'updatedAt'> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  if (typeof obj.alphaTex !== 'string' || !obj.alphaTex.trim()) return null;
  const tuningId =
    typeof obj.tuningId === 'string' && VALID_TUNING_IDS.has(obj.tuningId)
      ? obj.tuningId
      : 'standard';
  return {
    title: obj.title.trim(),
    style: typeof obj.style === 'string' && obj.style.trim() ? obj.style.trim() : '综合',
    tuningId,
    bpm: typeof obj.bpm === 'number' ? clampBpm(obj.bpm) : 90,
    alphaTex: obj.alphaTex.trim(),
    notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
  };
}

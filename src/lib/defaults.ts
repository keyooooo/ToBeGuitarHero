import type {
  AiSettings,
  DailyJournalEntry,
  GuitarRiff,
  MetronomeConfig,
  PracticeDrill,
  TimeSignature,
} from '../types';

export const BPM_MIN = 40;
export const BPM_MAX = 240;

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

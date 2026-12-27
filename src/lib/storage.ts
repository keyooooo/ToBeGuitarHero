import type {
  AiSettings,
  DailyJournalEntry,
  DrillCompletion,
  DrumPattern,
  GuitarRiff,
  MetronomeConfig,
  PracticeDrill,
  Subdivision,
  ThemeMode,
  TimeSignature,
} from '../types';
import {
  clampBpm,
  DEFAULT_AI_SETTINGS,
  DEFAULT_DRILLS,
  DEFAULT_METRONOME,
  DEFAULT_RIFFS,
  sanitizeHttpUrl,
} from './defaults';
import { TUNING_PRESETS } from './musicTheory';

export { DEFAULT_AI_SETTINGS, DEFAULT_DRILLS, DEFAULT_METRONOME, DEFAULT_RIFFS };

const KEYS = {
  theme: 'tbgh:theme',
  metronome: 'tbgh:metronome',
  drills: 'tbgh:drills',
  riffs: 'tbgh:riffs',
  journals: 'tbgh:journals',
  journeyStart: 'tbgh:journey-start',
  aiSettings: 'tbgh:ai-settings',
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_CATEGORIES = new Set<PracticeDrill['category']>(['technique', 'rhythm', 'theory', 'song']);
const VALID_TIME_SIGS = new Set<TimeSignature>(['4/4', '3/4', '6/8']);
const VALID_PATTERNS = new Set<DrumPattern>(['click', 'rock', 'funk', 'blues']);
const VALID_SUBDIVISIONS = new Set<Subdivision>([1, 2, 3, 4]);
const VALID_TUNING_IDS = new Set(TUNING_PRESETS.map((t) => t.id));

type StorageErrorListener = (message: string) => void;
const errorListeners = new Set<StorageErrorListener>();

export function subscribeStorageErrors(listener: StorageErrorListener): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

function notifyStorageError(message: string) {
  errorListeners.forEach((fn) => fn(message));
}

function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    notifyStorageError('本地存储写入失败（可能是空间已满或浏览器隐私模式受限），建议及时导出 JSON 备份。');
    return false;
  }
}

export function formatDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadTheme(): ThemeMode {
  return safeGetItem(KEYS.theme) === 'light' ? 'light' : 'dark';
}

export function saveTheme(theme: ThemeMode): boolean {
  return safeSetItem(KEYS.theme, theme);
}

export function loadJourneyStartDate(): string {
  const raw = safeGetItem(KEYS.journeyStart);
  if (raw && DATE_KEY_RE.test(raw)) return raw;
  const today = formatDateKey();
  safeSetItem(KEYS.journeyStart, today);
  return today;
}

export function saveJourneyStartDate(dateKey: string): boolean {
  if (!DATE_KEY_RE.test(dateKey)) return false;
  return safeSetItem(KEYS.journeyStart, dateKey);
}

export function normalizeMetronomeConfig(raw: unknown): MetronomeConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_METRONOME;
  const obj = raw as Record<string, unknown>;
  const rawSt = obj.speedTrainer && typeof obj.speedTrainer === 'object' ? (obj.speedTrainer as Record<string, unknown>) : {};
  const rawGap = obj.gapClick && typeof obj.gapClick === 'object' ? (obj.gapClick as Record<string, unknown>) : {};

  const safeInt = (val: unknown, min: number, max: number, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, Math.round(val))) : fallback;

  const safeVol =
    typeof obj.volume === 'number' && Number.isFinite(obj.volume)
      ? Math.max(0, Math.min(1, obj.volume))
      : DEFAULT_METRONOME.volume;

  return {
    bpm: typeof obj.bpm === 'number' ? clampBpm(obj.bpm) : DEFAULT_METRONOME.bpm,
    timeSignature: VALID_TIME_SIGS.has(obj.timeSignature as TimeSignature)
      ? (obj.timeSignature as TimeSignature)
      : DEFAULT_METRONOME.timeSignature,
    subdivision: VALID_SUBDIVISIONS.has(obj.subdivision as Subdivision)
      ? (obj.subdivision as Subdivision)
      : DEFAULT_METRONOME.subdivision,
    pattern: VALID_PATTERNS.has(obj.pattern as DrumPattern)
      ? (obj.pattern as DrumPattern)
      : DEFAULT_METRONOME.pattern,
    volume: safeVol,
    accentFirstBeat: typeof obj.accentFirstBeat === 'boolean' ? obj.accentFirstBeat : DEFAULT_METRONOME.accentFirstBeat,
    visualLatencyMs: safeInt(obj.visualLatencyMs, 0, 400, DEFAULT_METRONOME.visualLatencyMs),
    outputDeviceId: typeof obj.outputDeviceId === 'string' ? obj.outputDeviceId : DEFAULT_METRONOME.outputDeviceId,
    speedTrainer: {
      enabled: typeof rawSt.enabled === 'boolean' ? rawSt.enabled : DEFAULT_METRONOME.speedTrainer.enabled,
      stepBpm: safeInt(rawSt.stepBpm, 1, 20, DEFAULT_METRONOME.speedTrainer.stepBpm),
      everyBars: safeInt(rawSt.everyBars, 1, 32, DEFAULT_METRONOME.speedTrainer.everyBars),
      maxBpm: safeInt(rawSt.maxBpm, 50, 240, DEFAULT_METRONOME.speedTrainer.maxBpm),
    },
    gapClick: {
      enabled: typeof rawGap.enabled === 'boolean' ? rawGap.enabled : DEFAULT_METRONOME.gapClick.enabled,
      playBars: safeInt(rawGap.playBars, 1, 16, DEFAULT_METRONOME.gapClick.playBars),
      muteBars: safeInt(rawGap.muteBars, 1, 8, DEFAULT_METRONOME.gapClick.muteBars),
    },
  };
}

export function normalizeDrills(raw: unknown): PracticeDrill[] | null {
  if (!Array.isArray(raw)) return null;
  const result: PracticeDrill[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    const category = VALID_CATEGORIES.has(obj.category as PracticeDrill['category'])
      ? (obj.category as PracticeDrill['category'])
      : 'technique';
    result.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `drill-import-${i}`,
      title: obj.title.trim(),
      category,
      targetMinutes:
        typeof obj.targetMinutes === 'number' && Number.isFinite(obj.targetMinutes)
          ? Math.max(1, Math.min(180, Math.round(obj.targetMinutes)))
          : 5,
      currentBpm: typeof obj.currentBpm === 'number' ? clampBpm(obj.currentBpm) : 75,
      targetBpm: typeof obj.targetBpm === 'number' ? clampBpm(obj.targetBpm) : 100,
      notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
    });
  }
  return result;
}

export function normalizeRiffs(raw: unknown): GuitarRiff[] | null {
  if (!Array.isArray(raw)) return null;
  const now = new Date().toISOString();
  const result: GuitarRiff[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    if (typeof obj.alphaTex !== 'string' || !obj.alphaTex.trim()) continue;
    const tuningId =
      typeof obj.tuningId === 'string' && VALID_TUNING_IDS.has(obj.tuningId)
        ? obj.tuningId
        : 'standard';
    result.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `riff-import-${i}`,
      title: obj.title.trim(),
      style: typeof obj.style === 'string' && obj.style.trim() ? obj.style.trim() : '综合',
      tuningId,
      bpm: typeof obj.bpm === 'number' ? clampBpm(obj.bpm) : 90,
      alphaTex: obj.alphaTex.trim(),
      notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
    });
  }
  return result;
}

export function normalizeJournals(raw: unknown): Record<string, DailyJournalEntry> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, DailyJournalEntry> = {};
  const entries = Object.entries(raw as Record<string, unknown>);

  for (const [key, val] of entries) {
    if (FORBIDDEN_KEYS.has(key) || !DATE_KEY_RE.test(key)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;

    const rawCompletions = Array.isArray(obj.completions) ? obj.completions : [];
    const completions: DrillCompletion[] = [];
    for (const c of rawCompletions) {
      if (!c || typeof c !== 'object') continue;
      const co = c as Record<string, unknown>;
      if (typeof co.title !== 'string' || !co.title.trim()) continue;
      completions.push({
        drillId: typeof co.drillId === 'string' ? co.drillId : `imported-${completions.length}`,
        title: co.title.trim(),
        bpm: typeof co.bpm === 'number' ? clampBpm(co.bpm) : 80,
        minutes:
          typeof co.minutes === 'number' && Number.isFinite(co.minutes)
            ? Math.max(0, Math.min(600, Math.round(co.minutes)))
            : 0,
        completedAt: typeof co.completedAt === 'string' ? co.completedAt : new Date().toISOString(),
      });
    }

    const rawLinks = Array.isArray(obj.tabLinks) ? obj.tabLinks : [];
    const tabLinks: string[] = [];
    for (const link of rawLinks) {
      if (typeof link !== 'string') continue;
      const safeUrl = sanitizeHttpUrl(link);
      if (safeUrl) tabLinks.push(safeUrl);
    }

    out[key] = {
      date: key,
      totalMinutes:
        typeof obj.totalMinutes === 'number' && Number.isFinite(obj.totalMinutes)
          ? Math.max(0, Math.min(1440, Math.round(obj.totalMinutes)))
          : 0,
      completions,
      markdown: typeof obj.markdown === 'string' ? obj.markdown : '',
      tabLinks,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    };
  }
  return out;
}

export function loadMetronome(): MetronomeConfig {
  const raw = safeGetItem(KEYS.metronome);
  if (!raw) return DEFAULT_METRONOME;
  try {
    return normalizeMetronomeConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_METRONOME;
  }
}

export function saveMetronome(config: MetronomeConfig): boolean {
  return safeSetItem(KEYS.metronome, JSON.stringify(config));
}

export function loadDrills(): PracticeDrill[] {
  const raw = safeGetItem(KEYS.drills);
  if (raw === null) return DEFAULT_DRILLS;
  try {
    const normalized = normalizeDrills(JSON.parse(raw));
    return normalized ?? DEFAULT_DRILLS;
  } catch {
    return DEFAULT_DRILLS;
  }
}

export function saveDrills(drills: PracticeDrill[]): boolean {
  return safeSetItem(KEYS.drills, JSON.stringify(drills));
}

export function loadRiffs(): GuitarRiff[] {
  const raw = safeGetItem(KEYS.riffs);
  if (raw === null) return DEFAULT_RIFFS;
  try {
    const normalized = normalizeRiffs(JSON.parse(raw));
    return normalized ?? DEFAULT_RIFFS;
  } catch {
    return DEFAULT_RIFFS;
  }
}

export function saveRiffs(riffs: GuitarRiff[]): boolean {
  return safeSetItem(KEYS.riffs, JSON.stringify(riffs));
}

export function loadJournals(): Record<string, DailyJournalEntry> {
  const raw = safeGetItem(KEYS.journals);
  if (!raw) return {};
  try {
    return normalizeJournals(JSON.parse(raw)) ?? {};
  } catch {
    return {};
  }
}

export function saveJournals(journals: Record<string, DailyJournalEntry>): boolean {
  return safeSetItem(KEYS.journals, JSON.stringify(journals));
}

export function loadAiSettings(): AiSettings {
  const raw = safeGetItem(KEYS.aiSettings);
  if (!raw) return DEFAULT_AI_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return { ...DEFAULT_AI_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(settings: AiSettings): boolean {
  return safeSetItem(KEYS.aiSettings, JSON.stringify(settings));
}

export interface ParsedBackupPayload {
  drills?: PracticeDrill[];
  riffs?: GuitarRiff[];
  journals?: Record<string, DailyJournalEntry>;
  journeyStartDate?: string;
  metronome?: MetronomeConfig;
}

export function parseAndValidateBackupJson(rawText: string): {
  ok: true;
  data: ParsedBackupPayload;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: '导入失败：文件不是合法的 JSON 格式。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '导入失败：备份根结构应为 JSON 对象。' };
  }

  const obj = parsed as Record<string, unknown>;
  const data: ParsedBackupPayload = {};

  if ('drills' in obj) {
    const drills = normalizeDrills(obj.drills);
    if (!drills) {
      return { ok: false, error: '导入失败：drills 字段格式无效。' };
    }
    data.drills = drills;
  }

  if ('riffs' in obj) {
    const riffs = normalizeRiffs(obj.riffs);
    if (!riffs) {
      return { ok: false, error: '导入失败：riffs 字段格式无效。' };
    }
    data.riffs = riffs;
  }

  if ('journals' in obj) {
    const journals = normalizeJournals(obj.journals);
    if (!journals) {
      return { ok: false, error: '导入失败：journals 字段格式无效（必须为日期映射对象）。' };
    }
    data.journals = journals;
  }

  if ('journeyStartDate' in obj && typeof obj.journeyStartDate === 'string' && DATE_KEY_RE.test(obj.journeyStartDate)) {
    data.journeyStartDate = obj.journeyStartDate;
  }

  if ('metronome' in obj) {
    if (!obj.metronome || typeof obj.metronome !== 'object' || Array.isArray(obj.metronome)) {
      return { ok: false, error: '导入失败：metronome 字段格式无效。' };
    }
    data.metronome = normalizeMetronomeConfig(obj.metronome);
  }

  if (!data.drills && !data.riffs && !data.journals && !data.metronome) {
    return { ok: false, error: '导入失败：文件中未包含可识别的练琴备份数据。' };
  }

  return { ok: true, data };
}

export function buildWeeklyTutorSummary(
  journals: Record<string, DailyJournalEntry>,
  drills: PracticeDrill[],
): string {
  const today = new Date();
  const lines: string[] = ['## 最近 7 天电吉他练琴记录', ''];
  let activeDays = 0;
  let totalMins = 0;

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const key = formatDateKey(d);
    const entry = journals[key];
    if (!entry) continue;
    if (entry.totalMinutes > 0 || entry.completions.length > 0 || entry.markdown.trim()) {
      activeDays++;
      totalMins += entry.totalMinutes;
      lines.push(`### ${key}（共 ${entry.totalMinutes} 分钟）`);
      if (entry.completions.length > 0) {
        entry.completions.forEach((c) => {
          lines.push(`- ${c.title}：${c.bpm} BPM / ${c.minutes} 分钟`);
        });
      }
      if (entry.markdown.trim()) {
        lines.push(`> 练琴笔记：${entry.markdown.trim().replace(/\n+/g, ' ')}`);
      }
      lines.push('');
    }
  }

  if (activeDays === 0) {
    lines.push('最近 7 天还没有完成打卡记录，今天准备重新开始第一练。', '');
  } else {
    lines.unshift(`统计：近 7 天打卡 ${activeDays} 天，累计练习 ${totalMins} 分钟。\n`);
  }

  lines.push('## 当前每日练习菜单');
  drills.forEach((drill) => {
    lines.push(
      `- ${drill.title}（当前 ${drill.currentBpm} BPM → 目标 ${drill.targetBpm} BPM，计划 ${drill.targetMinutes} 分钟）`,
    );
  });

  return lines.join('\n');
}

export function exportFullBackupJson(liveData?: {
  drills?: PracticeDrill[];
  riffs?: GuitarRiff[];
  journals?: Record<string, DailyJournalEntry>;
  journeyStartDate?: string;
  metronome?: MetronomeConfig;
}): string {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      journeyStartDate: liveData?.journeyStartDate ?? loadJourneyStartDate(),
      drills: liveData?.drills ?? loadDrills(),
      riffs: liveData?.riffs ?? loadRiffs(),
      journals: liveData?.journals ?? loadJournals(),
      metronome: liveData?.metronome ?? loadMetronome(),
    },
    null,
    2,
  );
}

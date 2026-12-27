import type { AiSettings, DailyJournalEntry, MetronomeConfig, PracticeDrill, ThemeMode } from '../types';

const KEYS = {
  theme: 'tbgh:theme',
  metronome: 'tbgh:metronome',
  drills: 'tbgh:drills',
  journals: 'tbgh:journals',
  aiSettings: 'tbgh:ai-settings',
};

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

export const DEFAULT_METRONOME: MetronomeConfig = {
  bpm: 80,
  timeSignature: '4/4',
  subdivision: 1,
  pattern: 'rock',
  volume: 0.75,
  accentFirstBeat: true,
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
  baseUrl: 'https://api.moonshot.cn/v1',
  apiKey: '',
  model: 'kimi-k2-turbo-preview',
  visionModel: 'moonshot-v1-8k-vision-preview',
  useProxy: true,
  playerProfile:
    '一年半没弹电吉他，正在重新捡起基本功、节奏和实用乐理。请用通俗直白的中文讲解，尽量结合吉他指板品格和实际弹奏动作，少堆砌枯燥术语。',
};

export function formatDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadTheme(): ThemeMode {
  const raw = localStorage.getItem(KEYS.theme);
  return raw === 'light' ? 'light' : 'dark';
}

export function saveTheme(theme: ThemeMode) {
  localStorage.setItem(KEYS.theme, theme);
}

export function loadMetronome(): MetronomeConfig {
  try {
    const raw = localStorage.getItem(KEYS.metronome);
    if (!raw) return DEFAULT_METRONOME;
    const parsed = JSON.parse(raw) as Partial<MetronomeConfig>;
    return {
      ...DEFAULT_METRONOME,
      ...parsed,
      speedTrainer: { ...DEFAULT_METRONOME.speedTrainer, ...(parsed.speedTrainer ?? {}) },
      gapClick: { ...DEFAULT_METRONOME.gapClick, ...(parsed.gapClick ?? {}) },
    };
  } catch {
    return DEFAULT_METRONOME;
  }
}

export function saveMetronome(config: MetronomeConfig) {
  localStorage.setItem(KEYS.metronome, JSON.stringify(config));
}

export function loadDrills(): PracticeDrill[] {
  try {
    const raw = localStorage.getItem(KEYS.drills);
    if (!raw) return DEFAULT_DRILLS;
    const parsed = JSON.parse(raw) as PracticeDrill[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_DRILLS;
  } catch {
    return DEFAULT_DRILLS;
  }
}

export function saveDrills(drills: PracticeDrill[]) {
  localStorage.setItem(KEYS.drills, JSON.stringify(drills));
}

export function loadJournals(): Record<string, DailyJournalEntry> {
  try {
    const raw = localStorage.getItem(KEYS.journals);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DailyJournalEntry>;
  } catch {
    return {};
  }
}

export function saveJournals(journals: Record<string, DailyJournalEntry>) {
  localStorage.setItem(KEYS.journals, JSON.stringify(journals));
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(KEYS.aiSettings);
    if (!raw) return DEFAULT_AI_SETTINGS;
    return { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(raw) as Partial<AiSettings>) };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(settings: AiSettings) {
  localStorage.setItem(KEYS.aiSettings, JSON.stringify(settings));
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

export function exportFullBackupJson(): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      drills: loadDrills(),
      journals: loadJournals(),
      metronome: loadMetronome(),
    },
    null,
    2,
  );
}

export type ThemeMode = 'dark' | 'light';

export type NavSection = 'practice' | 'riffs' | 'books' | 'fretboard';

export type ScoreViewMode = 'both' | 'tab' | 'score';

export type TimeSignature = '4/4' | '3/4' | '6/8';

export type Subdivision = 1 | 2 | 3 | 4;

export type DrumPattern = 'click' | 'rock' | 'funk' | 'blues';

export interface MetronomeConfig {
  bpm: number;
  timeSignature: TimeSignature;
  subdivision: Subdivision;
  pattern: DrumPattern;
  volume: number; // 0..1
  accentFirstBeat: boolean;
  visualLatencyMs: number; // 0..400 ms Bluetooth audio-to-LED sync offset
  outputDeviceId: string; // '' = system default audio output
  speedTrainer: {
    enabled: boolean;
    stepBpm: number;
    everyBars: number;
    maxBpm: number;
  };
  gapClick: {
    enabled: boolean;
    playBars: number;
    muteBars: number;
  };
}

export interface PracticeDrill {
  id: string;
  title: string;
  category: 'technique' | 'rhythm' | 'theory' | 'song';
  targetMinutes: number;
  currentBpm: number;
  targetBpm: number;
  notes?: string;
}

export interface GuitarRiff {
  id: string;
  title: string;
  style: string;
  tuningId: string;
  bpm: number;
  alphaTex: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DrillCompletion {
  drillId: string;
  title: string;
  bpm: number;
  minutes: number;
  completedAt: string;
}

export interface DailyJournalEntry {
  date: string; // YYYY-MM-DD
  totalMinutes: number;
  completions: DrillCompletion[];
  markdown: string;
  tabLinks: string[];
  updatedAt: string;
}

export interface PdfBookMeta {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  lastPage: number;
  addedAt: string;
}

export type ReasoningEffort = 'default' | 'low' | 'high' | 'max';

export interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel: string;
  reasoningEffort: ReasoningEffort;
  useProxy: boolean;
  playerProfile: string;
}

export interface AiAttachment {
  id: string;
  type: 'text' | 'image';
  label: string;
  content: string; // plain text or data:image/png;base64,...
  source?: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  attachments?: AiAttachment[];
  createdAt: string;
}

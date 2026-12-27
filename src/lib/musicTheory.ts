export const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const INTERVAL_LABELS = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'] as const;

export interface TuningPreset {
  id: string;
  name: string;
  shortLabel: string;
  /** From 6th string (low) to 1st string (high) */
  midiNotes: [number, number, number, number, number, number];
}

export const TUNING_PRESETS: TuningPreset[] = [
  {
    id: 'standard',
    name: '标准调音 (E Standard)',
    shortLabel: 'E A D G B e',
    midiNotes: [40, 45, 50, 55, 59, 64],
  },
  {
    id: 'drop-d',
    name: 'Drop D 调音',
    shortLabel: 'D A D G B e',
    midiNotes: [38, 45, 50, 55, 59, 64],
  },
  {
    id: 'eb-standard',
    name: '全降半音 (Eb Standard)',
    shortLabel: 'Eb Ab Db Gb Bb eb',
    midiNotes: [39, 44, 49, 54, 58, 63],
  },
  {
    id: 'd-standard',
    name: '全降全音 (D Standard)',
    shortLabel: 'D G C F A d',
    midiNotes: [38, 43, 48, 53, 57, 62],
  },
];

export interface ScaleDefinition {
  id: string;
  name: string;
  group: 'scale' | 'chord';
  intervals: number[];
  hint: string;
}

export const SCALE_DEFINITIONS: ScaleDefinition[] = [
  {
    id: 'minor-pentatonic',
    name: '小调五声音阶 (Minor Pentatonic)',
    group: 'scale',
    intervals: [0, 3, 5, 7, 10],
    hint: '电吉他摇滚/布鲁斯即兴的绝对主力，先熟记第 1 把位和根音位置。',
  },
  {
    id: 'major-pentatonic',
    name: '大调五声音阶 (Major Pentatonic)',
    group: 'scale',
    intervals: [0, 2, 4, 7, 9],
    hint: '流行、乡村与明亮旋律常用的 5 音音阶，和关系小调指型完全共享。',
  },
  {
    id: 'blues',
    name: '布鲁斯音阶 (Blues)',
    group: 'scale',
    intervals: [0, 3, 5, 6, 7, 10],
    hint: '在小调五声基础上加入 b5 蓝调音，推弦与滑音味道最浓。',
  },
  {
    id: 'major',
    name: '自然大调音阶 (Major / Ionian)',
    group: 'scale',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    hint: '所有现代乐理的基准尺，用来推算音程与和弦级数。',
  },
  {
    id: 'natural-minor',
    name: '自然小调音阶 (Natural Minor)',
    group: 'scale',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    hint: '摇滚与金属常用小调色彩（b3、b6、b7）。',
  },
  {
    id: 'dorian',
    name: '多利亚调式 (Dorian)',
    group: 'scale',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    hint: '带还原 6 音的小调风味，Funk 与融合摇滚最爱。',
  },
  {
    id: 'power-chord',
    name: '强力和弦 (Power Chord 5)',
    group: 'chord',
    intervals: [0, 7],
    hint: '根音 + 纯五度，电吉他失真音色下最干脆有力的伴奏骨架。',
  },
  {
    id: 'major-triad',
    name: '大三和弦 (Major Triad)',
    group: 'chord',
    intervals: [0, 4, 7],
    hint: '1 - 3 - 5，搞清指板各把位三和弦是摆脱死记和弦图的关键。',
  },
  {
    id: 'minor-triad',
    name: '小三和弦 (Minor Triad)',
    group: 'chord',
    intervals: [0, 3, 7],
    hint: '1 - b3 - 5，把大三和弦的三音降半音即得。',
  },
  {
    id: 'dom7',
    name: '属七和弦 (Dominant 7th)',
    group: 'chord',
    intervals: [0, 4, 7, 10],
    hint: '1 - 3 - 5 - b7，12 小节布鲁斯的核心张力和弦。',
  },
];

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteLabel(midi: number): string {
  const note = NOTE_NAMES_SHARP[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

export function midiToNoteName(midi: number): string {
  return NOTE_NAMES_SHARP[((midi % 12) + 12) % 12];
}

export interface DetectedPitch {
  frequency: number;
  midi: number;
  noteName: string;
  octave: number;
  cents: number; // -50 .. +50
}

export function frequencyToPitch(freq: number): DetectedPitch {
  const exactMidi = 69 + 12 * Math.log2(freq / 440);
  const nearestMidi = Math.round(exactMidi);
  const cents = Math.round((exactMidi - nearestMidi) * 100);
  const noteName = NOTE_NAMES_SHARP[((nearestMidi % 12) + 12) % 12];
  const octave = Math.floor(nearestMidi / 12) - 1;
  return {
    frequency: freq,
    midi: nearestMidi,
    noteName,
    octave,
    cents,
  };
}

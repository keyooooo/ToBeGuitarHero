export const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const INTERVAL_LABELS = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'] as const;

export interface TuningPreset {
  id: string;
  name: string;
  shortLabel: string;
  group: 'standard' | 'midwest-emo';
  /** From 6th string (low) to 1st string (high) */
  midiNotes: [number, number, number, number, number, number];
  /** alphaTex tuning string from 1st string (high) to 6th string (low) */
  alphaTexTuning: string;
  emoTip?: string;
}

export const TUNING_PRESETS: TuningPreset[] = [
  {
    id: 'standard',
    name: '标准调音 (E Standard)',
    shortLabel: 'E A D G B e',
    group: 'standard',
    midiNotes: [40, 45, 50, 55, 59, 64],
    alphaTexTuning: 'E4 B3 G3 D3 A2 E2',
  },
  {
    id: 'drop-d',
    name: 'Drop D 调音',
    shortLabel: 'D A D G B e',
    group: 'standard',
    midiNotes: [38, 45, 50, 55, 59, 64],
    alphaTexTuning: 'E4 B3 G3 D3 A2 D2',
  },
  {
    id: 'eb-standard',
    name: '全降半音 (Eb Standard)',
    shortLabel: 'Eb Ab Db Gb Bb eb',
    group: 'standard',
    midiNotes: [39, 44, 49, 54, 58, 63],
    alphaTexTuning: 'Eb4 Bb3 Gb3 Db3 Ab2 Eb2',
  },
  {
    id: 'd-standard',
    name: '全降全音 (D Standard)',
    shortLabel: 'D G C F A d',
    group: 'standard',
    midiNotes: [38, 43, 48, 53, 57, 62],
    alphaTexTuning: 'D4 A3 F3 C3 G2 D2',
  },
  {
    id: 'facgce',
    name: 'FACGCE (Midwest Emo · Open Fmaj9)',
    shortLabel: 'F A C G C E',
    group: 'midwest-emo',
    midiNotes: [41, 45, 48, 55, 60, 64],
    alphaTexTuning: 'E4 C4 G3 C3 A2 F2',
    emoTip:
      'American Football 代表调弦（空弦即 Fmaj9，天然契合 C 大调 / F 利底亚）。常用指型：0-3-0-0-0-0 (Fmaj9)、2-3-0-0-0-0 (G6)、4-3-0-0-0-0 (Am7)；0/2/4/5/7 品配合空弦锤击与点弦极易出味。',
  },
  {
    id: 'daeac#e',
    name: 'DAEAC#E (Midwest Emo · Open A/D)',
    shortLabel: 'D A E A C# E',
    group: 'midwest-emo',
    midiNotes: [38, 45, 52, 57, 61, 64],
    alphaTexTuning: 'E4 C#4 A3 E3 A2 D2',
    emoTip:
      '最经典的 A 大调 / D 利底亚中西部情绪摇滚调弦（空弦构成 Dmaj9sus2 声响，与 FACGCE 同样主打高音空弦延音与低音游走）。常用低音指型：0-0-0-0-0-0 (Dmaj9)、2-0-0-0-0-0 (E)、4-0-0-0-0-0 (F#m7)、7-0-0-0-0-0 (A)。',
  },
  {
    id: 'dadgad',
    name: 'DADGAD (开放挂四 · Emo / Math Rock)',
    shortLabel: 'D A D G A D',
    group: 'midwest-emo',
    midiNotes: [38, 45, 50, 55, 57, 62],
    alphaTexTuning: 'D4 A3 G3 D3 A2 D2',
    emoTip:
      '空弦为 Dsus4，既没有明确大三度也没有小三度，留白感极强，适合大跨度分解和弦与数学摇滚/情绪摇滚扫弦。',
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
    hint: '所有现代乐理的基准尺，用来推算音程与和弦级数；也是 Midwest Emo 的核心音阶框架。',
  },
  {
    id: 'lydian',
    name: '利底亚调式 (Lydian · Midwest Emo #4)',
    group: 'scale',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    hint: '大调升高 4 音（#4），带有漂浮、怀旧又带点酸涩的梦幻感，是中西部情绪摇滚和数学摇滚的灵魂色彩。',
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
    id: 'maj9',
    name: '大九和弦 (Maj9 · Midwest Emo 招牌)',
    group: 'chord',
    intervals: [0, 2, 4, 7, 11],
    hint: '1 - 3 - 5 - 7 - 9，像 FACGCE 空弦直接扫出来的就是 Fmaj9，空灵通透。',
  },
  {
    id: 'maj7',
    name: '大七和弦 (Maj7)',
    group: 'chord',
    intervals: [0, 4, 7, 11],
    hint: '1 - 3 - 5 - 7，清音（Clean）分解和弦和情绪摇滚最常用的温柔底色。',
  },
  {
    id: 'add9',
    name: '加九和弦 (Add9)',
    group: 'chord',
    intervals: [0, 2, 4, 7],
    hint: '1 - 3 - 5 - 9，在三和弦上叠一个明亮的 9 音，点弦和泛音分解极好听。',
  },
  {
    id: 'min7',
    name: '小七和弦 (m7)',
    group: 'chord',
    intervals: [0, 3, 7, 10],
    hint: '1 - b3 - 5 - b7，配合 IV 级大七/大九和弦交替（如 Fmaj9 → Am7）就是最经典的 emo 进行。',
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

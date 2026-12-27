import { useState } from 'react';
import { Bot, Volume2 } from 'lucide-react';
import { audioEngine } from '../lib/audioEngine';
import {
  INTERVAL_LABELS,
  midiToFrequency,
  midiToNoteLabel,
  midiToNoteName,
  NOTE_NAMES_SHARP,
  SCALE_DEFINITIONS,
  TUNING_PRESETS,
} from '../lib/musicTheory';
import type { AiAttachment } from '../types';

interface FretboardViewProps {
  onAskAi: (question: string, attachments: AiAttachment[]) => void;
}

const SINGLE_MARKERS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_MARKERS = new Set([12, 24]);

export function FretboardView({ onAskAi }: FretboardViewProps) {
  const [rootIndex, setRootIndex] = useState<number>(9); // A
  const [scaleId, setScaleId] = useState<string>('minor-pentatonic');
  const [tuningId, setTuningId] = useState<string>('standard');
  const [fretCount, setFretCount] = useState<15 | 24>(15);
  const [labelMode, setLabelMode] = useState<'note' | 'interval'>('note');
  const [lastPlucked, setLastPlucked] = useState<{
    stringNum: number;
    fret: number;
    noteLabel: string;
    interval: string;
    freq: number;
  } | null>(null);

  const tuning = TUNING_PRESETS.find((t) => t.id === tuningId) ?? TUNING_PRESETS[0];
  const scale = SCALE_DEFINITIONS.find((s) => s.id === scaleId) ?? SCALE_DEFINITIONS[0];
  const rootName = NOTE_NAMES_SHARP[rootIndex];
  const intervalSet = new Set(scale.intervals);

  // Display top-to-bottom as 1st string (high e) to 6th string (low E), matching TAB
  const displayStrings = [...tuning.midiNotes].reverse().map((openMidi, rowIdx) => ({
    stringNum: rowIdx + 1,
    openMidi,
  }));

  const handlePluck = (stringNum: number, fret: number, midi: number) => {
    const freq = midiToFrequency(midi);
    audioEngine.playGuitarTone(freq, 1.45);
    const semitoneFromRoot = (((midi % 12) - rootIndex) + 12) % 12;
    setLastPlucked({
      stringNum,
      fret,
      noteLabel: midiToNoteLabel(midi),
      interval: INTERVAL_LABELS[semitoneFromRoot],
      freq,
    });
  };

  const handleAskAboutScale = () => {
    const scaleNotes = scale.intervals
      .map((semi) => `${NOTE_NAMES_SHARP[(rootIndex + semi) % 12]}(${INTERVAL_LABELS[semi]})`)
      .join('、');
    onAskAi(
      `请教我怎么在电吉他上记住并练好「${rootName} ${scale.name}」，给我一个 5 分钟可照着弹的把位练习顺序。`,
      [
        {
          id: `fb-${Date.now()}`,
          type: 'text',
          label: `当前指板视图：${rootName} ${scale.name}`,
          content: `调弦：${tuning.name}（${tuning.shortLabel}）\n构成音与音程：${scaleNotes}`,
        },
      ],
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-5 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">交互式指板与乐理</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            点击任意品格即可通过音箱试听音高；橙色高亮为根音，用来把抽象乐理直接映射到指板。
          </p>
        </div>

        <button
          type="button"
          onClick={handleAskAboutScale}
          className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            color: 'var(--accent)',
          }}
        >
          <Bot className="h-3.5 w-3.5" />
          <span>问私教 {rootName} {scale.name.split(' ')[0]} 怎么练</span>
        </button>
      </div>

      {/* Controls Strip */}
      <div
        className="flex flex-wrap items-center gap-3 rounded-xl border p-3.5"
        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
      >
        {/* Root Note Pills */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1.5 text-xs font-medium text-[var(--text-muted)]">根音</span>
          {NOTE_NAMES_SHARP.map((note, idx) => {
            const active = idx === rootIndex;
            return (
              <button
                key={note}
                type="button"
                onClick={() => setRootIndex(idx)}
                className="btn-tactile mono-num h-7 min-w-8 rounded border px-2 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-elevated)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent-ink)' : 'var(--text-primary)',
                }}
              >
                {note}
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px hidden md:block" style={{ backgroundColor: 'var(--border-subtle)' }} />

        {/* Scale / Chord Selector */}
        <select
          aria-label="选择音阶或和弦"
          value={scaleId}
          onChange={(e) => setScaleId(e.target.value)}
          className="h-8 rounded-md border px-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
        >
          <optgroup label="常用音阶">
            {SCALE_DEFINITIONS.filter((s) => s.group === 'scale').map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="常用和弦骨架">
            {SCALE_DEFINITIONS.filter((s) => s.group === 'chord').map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
        </select>

        {/* Tuning */}
        <select
          aria-label="选择调弦"
          value={tuningId}
          onChange={(e) => setTuningId(e.target.value)}
          className="h-8 rounded-md border px-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <optgroup label="常规与降弦">
            {TUNING_PRESETS.filter((t) => t.group === 'standard').map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="中西部情绪摇滚 (Midwest Emo)">
            {TUNING_PRESETS.filter((t) => t.group === 'midwest-emo').map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
        </select>

        {/* Fret span 15 / 24 + Note vs Interval Toggle */}
        <div className="ml-auto flex items-center gap-2">
          <div
            className="flex rounded-md border p-0.5 text-xs"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setFretCount(15)}
              className="mono-num rounded px-2 py-1 font-medium cursor-pointer"
              style={{
                backgroundColor: fretCount === 15 ? 'var(--bg-elevated)' : 'transparent',
                color: fretCount === 15 ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              15品
            </button>
            <button
              type="button"
              onClick={() => setFretCount(24)}
              className="mono-num rounded px-2 py-1 font-medium cursor-pointer"
              style={{
                backgroundColor: fretCount === 24 ? 'var(--bg-elevated)' : 'transparent',
                color: fretCount === 24 ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              24品
            </button>
          </div>

          <div
            className="flex rounded-md border p-0.5 text-xs"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setLabelMode('note')}
              className="rounded px-2.5 py-1 font-medium cursor-pointer"
              style={{
                backgroundColor: labelMode === 'note' ? 'var(--bg-elevated)' : 'transparent',
                color: labelMode === 'note' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              音名
            </button>
            <button
              type="button"
              onClick={() => setLabelMode('interval')}
              className="rounded px-2.5 py-1 font-medium cursor-pointer"
              style={{
                backgroundColor: labelMode === 'interval' ? 'var(--bg-elevated)' : 'transparent',
                color: labelMode === 'interval' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              音程级数
            </button>
          </div>
        </div>
      </div>

      {/* Midwest Emo Quick Presets */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-[var(--text-muted)]">风格快捷调弦：</span>
        {[
          { label: 'FACGCE · F 利底亚 (Midwest Emo)', tuning: 'facgce', root: 5, scale: 'lydian' },
          { label: 'FACGCE · C 大调 (Twinkle)', tuning: 'facgce', root: 0, scale: 'major' },
          { label: 'DAEAC#E · A 大调 (Midwest Emo)', tuning: 'daeac#e', root: 9, scale: 'major' },
          { label: 'DADGAD · D 大九 / 开放挂四', tuning: 'dadgad', root: 2, scale: 'maj9' },
          { label: '标准调弦 · A 小调五声', tuning: 'standard', root: 9, scale: 'minor-pentatonic' },
        ].map((preset) => {
          const active =
            tuningId === preset.tuning && rootIndex === preset.root && scaleId === preset.scale;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setTuningId(preset.tuning);
                setRootIndex(preset.root);
                setScaleId(preset.scale);
              }}
              className="btn-tactile rounded-md border px-2.5 py-1 font-medium cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                borderColor: active ? 'var(--accent-border)' : 'var(--border-subtle)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Fretboard Canvas */}
      <div
        className="rounded-xl border p-4"
        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="overflow-x-auto pb-1">
          <div style={{ minWidth: fretCount === 24 ? '1220px' : '820px' }}>
          {/* Fret Numbers Header */}
          <div
            className="mb-2 grid text-center"
            style={{ gridTemplateColumns: `54px repeat(${fretCount}, minmax(0, 1fr))` }}
          >
            <span className="mono-num text-[11px] font-medium text-[var(--text-muted)]">空弦</span>
            {Array.from({ length: fretCount }, (_, i) => i + 1).map((fret) => (
              <span
                key={fret}
                className="mono-num text-[11px] font-medium"
                style={{
                  color:
                    SINGLE_MARKERS.has(fret) || DOUBLE_MARKERS.has(fret)
                      ? 'var(--text-primary)'
                      : 'var(--text-muted)',
                }}
              >
                {fret}
              </span>
            ))}
          </div>

          {/* Rosewood/Ebony Board */}
          <div
            className="relative overflow-hidden rounded-lg border py-2"
            style={{
              backgroundColor: 'var(--fretboard-wood)',
              borderColor: 'var(--border-strong)',
            }}
          >
            {/* Fret inlay markers */}
            <div
              className="pointer-events-none absolute inset-0 grid"
              style={{ gridTemplateColumns: `54px repeat(${fretCount}, minmax(0, 1fr))` }}
            >
              <div />
              {Array.from({ length: fretCount }, (_, i) => i + 1).map((fret) => (
                <div key={fret} className="relative flex flex-col items-center justify-center">
                  {SINGLE_MARKERS.has(fret) && (
                    <span
                      className="h-3 w-3 rounded-full opacity-55"
                      style={{ backgroundColor: 'var(--fretboard-inlay)' }}
                    />
                  )}
                  {DOUBLE_MARKERS.has(fret) && (
                    <div className="flex flex-col gap-12">
                      <span
                        className="h-3 w-3 rounded-full opacity-55"
                        style={{ backgroundColor: 'var(--fretboard-inlay)' }}
                      />
                      <span
                        className="h-3 w-3 rounded-full opacity-55"
                        style={{ backgroundColor: 'var(--fretboard-inlay)' }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Strings 1..6 */}
            {displayStrings.map(({ stringNum, openMidi }) => {
              const stringThickness = 1 + (stringNum - 1) * 0.42;
              return (
                <div
                  key={stringNum}
                  className="relative grid h-10 items-center"
                  style={{ gridTemplateColumns: `54px repeat(${fretCount}, minmax(0, 1fr))` }}
                >
                  {/* Continuous horizontal string wire */}
                  <div
                    className="pointer-events-none absolute left-[54px] right-0 top-1/2 -translate-y-1/2"
                    style={{
                      height: `${stringThickness}px`,
                      backgroundColor: 'var(--string-color)',
                      opacity: 0.72,
                    }}
                  />

                  {Array.from({ length: fretCount + 1 }, (_, fret) => {
                    const midi = openMidi + fret;
                    const noteClass = ((midi % 12) + 12) % 12;
                    const semitone = (noteClass - rootIndex + 12) % 12;
                    const inScale = intervalSet.has(semitone);
                    const isRoot = semitone === 0;
                    const label = labelMode === 'note' ? midiToNoteName(midi) : INTERVAL_LABELS[semitone];
                    const isJustPlucked =
                      lastPlucked?.stringNum === stringNum && lastPlucked?.fret === fret;

                    return (
                      <div
                        key={fret}
                        className="relative flex h-full items-center justify-center"
                        style={{
                          borderRight:
                            fret === 0
                              ? '4px solid var(--fretboard-nut)'
                              : '1.5px solid var(--fretboard-wire)',
                          backgroundColor: fret === 0 ? 'rgba(0, 0, 0, 0.28)' : 'transparent',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handlePluck(stringNum, fret, midi)}
                          title={`${stringNum}弦 ${fret}品 · ${midiToNoteLabel(midi)} (${INTERVAL_LABELS[semitone]})`}
                          className="btn-tactile mono-num relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold cursor-pointer"
                          style={{
                            backgroundColor: isRoot
                              ? 'var(--accent)'
                              : inScale
                                ? '#ebe7de'
                                : 'transparent',
                            color: isRoot
                              ? 'var(--accent-ink)'
                              : inScale
                                ? '#171614'
                                : 'rgba(236, 233, 226, 0.26)',
                            border: isJustPlucked
                              ? '2px solid var(--ok)'
                              : inScale
                                ? '1px solid rgba(0,0,0,0.22)'
                                : '1px solid transparent',
                          }}
                        >
                          {inScale || fret === 0 ? label : '·'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        </div>

        {/* Scale Theory Summary Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-medium text-[var(--text-primary)]">
              {rootName} {scale.name}
              <span className="mono-num ml-2 text-[var(--text-secondary)]">
                {scale.intervals
                  .map((semi) => `${NOTE_NAMES_SHARP[(rootIndex + semi) % 12]}(${INTERVAL_LABELS[semi]})`)
                  .join(' · ')}
              </span>
            </div>
            <p className="text-[var(--text-muted)]">{scale.hint}</p>
            {tuning.emoTip && (
              <p className="mt-1 text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--accent)]">调弦提示：</span>
                {tuning.emoTip}
              </p>
            )}
          </div>

          {lastPlucked && (
            <div
              className="mono-num flex items-center gap-2 rounded-md border px-3 py-1.5 text-[var(--text-primary)]"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <Volume2 className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>
                {lastPlucked.stringNum}弦 {lastPlucked.fret}品 · {lastPlucked.noteLabel} ({lastPlucked.interval}) ·{' '}
                {lastPlucked.freq.toFixed(1)} Hz
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

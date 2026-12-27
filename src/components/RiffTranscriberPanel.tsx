import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  MAX_TRANSCRIBE_SECONDS,
  transcribeAudioSegment,
  type TranscribeProgress,
} from '../lib/audioTranscriber';
import { BPM_MAX, BPM_MIN, parseClampedInt } from '../lib/defaults';
import { buildDemoGuitarWavBlob } from '../lib/demoGuitarAudio';
import { TUNING_PRESETS } from '../lib/musicTheory';
import {
  mapDetectedNotesToAlphaTex,
  type DetectedNote,
  type PositionPreference,
  type QuantizeDivision,
} from '../lib/tabMapper';
import type { ScoreViewMode, ThemeMode, TimeSignature } from '../types';
import { AudioWaveformPlayer, formatTimeSec } from './AudioWaveformPlayer';
import type { RiffFormData } from './RiffEditorForm';

const RiffScoreRenderer = lazy(() => import('./RiffScoreRenderer'));

interface RiffTranscriberPanelProps {
  theme: ThemeMode;
  viewMode: ScoreViewMode;
  onSaveRiff: (data: RiffFormData) => void;
  onClose: () => void;
}

const STAGE_LABEL: Record<TranscribeProgress['stage'], string> = {
  resampling: '重采样音频至 22.05 kHz…',
  'loading-model': '首次加载离线 Basic Pitch 模型…',
  inferring: '本地神经网络识别音高与起音…',
  decoding: '整理多音事件…',
};

export function RiffTranscriberPanel({
  theme,
  viewMode,
  onSaveRiff,
  onClose,
}: RiffTranscriberPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [decodingAudio, setDecodingAudio] = useState(false);

  const [selectionStart, setSelectionStart] = useState(0);
  const [selectionEnd, setSelectionEnd] = useState(0);

  // Cached raw MIDI output from Basic Pitch (allows instant re-mapping without re-running model)
  const [detectedNotes, setDetectedNotes] = useState<DetectedNote[] | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [progress, setProgress] = useState<TranscribeProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Instant mapping & riff metadata parameters
  const [title, setTitle] = useState('');
  const [style, setStyle] = useState('音频听扒');
  const [tuningId, setTuningId] = useState('standard');
  const [bpmDraft, setBpmDraft] = useState('100');
  const [timeSignature, setTimeSignature] = useState<TimeSignature>('4/4');
  const [quantize, setQuantize] = useState<QuantizeDivision>(8);
  const [position, setPosition] = useState<PositionPreference>('open');
  const [minAmplitude, setMinAmplitude] = useState(0.32);
  const [manualAlphaTex, setManualAlphaTex] = useState<string | null>(null);

  const bpm = parseClampedInt(bpmDraft, BPM_MIN, BPM_MAX, 100);

  // Cleanup object URL and in-flight inference on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const mappedResult = useMemo(() => {
    if (!detectedNotes) return null;
    return mapDetectedNotesToAlphaTex(detectedNotes, {
      tuningId,
      bpm,
      timeSignature,
      quantize,
      position,
      minAmplitude,
    });
  }, [detectedNotes, tuningId, bpm, timeSignature, quantize, position, minAmplitude]);

  const activeAlphaTex = manualAlphaTex ?? mappedResult?.alphaTex ?? '';
  const selectedDuration = Math.max(0, selectionEnd - selectionStart);
  const selectionTooLong = selectedDuration > MAX_TRANSCRIBE_SECONDS + 0.05;

  const loadAudioBlob = async (blob: Blob, displayName: string, defaultBpm?: number) => {
    abortRef.current?.abort();
    setErrorMsg(null);
    setDecodingAudio(true);
    setDetectedNotes(null);
    setManualAlphaTex(null);

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setDecodingAudio(false);
      setErrorMsg('当前浏览器不支持 Web Audio 解码。');
      return;
    }

    const ctx = new AudioCtx();
    try {
      const arrayBuffer = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      const nextUrl = URL.createObjectURL(blob);

      setAudioUrl(nextUrl);
      setAudioBuffer(decoded);
      setAudioFileName(displayName);
      setSelectionStart(0);
      setSelectionEnd(Math.min(decoded.duration, 12));
      setTitle(displayName.replace(/\.[^.]+$/, ''));
      if (defaultBpm) setBpmDraft(String(defaultBpm));
    } catch (err) {
      setErrorMsg(
        `音频解码失败：${err instanceof Error ? err.message : '请确认文件为常见音频格式（MP3/WAV/OGG/M4A）'}`,
      );
    } finally {
      setDecodingAudio(false);
      void ctx.close().catch(() => {});
    }
  };

  const handleRunAiTranscribe = async () => {
    if (!audioBuffer || transcribing || selectionTooLong) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setTranscribing(true);
    setErrorMsg(null);
    setManualAlphaTex(null);
    setProgress({ stage: 'resampling', percent: 5 });

    try {
      const notes = await transcribeAudioSegment(audioBuffer, {
        startSec: selectionStart,
        endSec: selectionEnd,
        onProgress: setProgress,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      setDetectedNotes(notes);
      if (notes.length === 0) {
        setErrorMsg('选中片段里未检测到清晰音符（可能是纯静音或鼓声过重），建议拉长选区或换一段清音吉他。');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(`AI 识别出错：${err instanceof Error ? err.message : '模型运行异常'}`);
    } finally {
      if (abortRef.current === controller) {
        setTranscribing(false);
        setProgress(null);
      }
    }
  };

  const handleSaveToLibrary = () => {
    const tex = activeAlphaTex.trim();
    if (!tex) return;
    onSaveRiff({
      title: title.trim() || '音频听扒段子',
      style: style.trim() || '音频听扒',
      tuningId,
      bpm,
      alphaTex: tex,
      notes: audioFileName
        ? `音频听扒来源：${audioFileName}（${formatTimeSec(selectionStart)} - ${formatTimeSec(selectionEnd)}），建议慢放核对细节把位。`
        : '通过音频听扒台生成，建议慢放核对细节把位。',
    });
  };

  return (
    <section
      className="space-y-4 rounded-xl border p-4 md:p-5"
      style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--accent-border)' }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <AudioWaveform className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              音频听扒台（纯本地慢放 + Basic Pitch AI 草稿）
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            拖入本地音频框选 4–8 小节做 A-B 慢放听扒，点「AI 识别」自动按当前调弦排品格；音频全程留在本地浏览器，不上传任何服务器。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
          >
            <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{audioBuffer ? '换一首音频' : '选择音频文件'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const demoBlob = buildDemoGuitarWavBlob();
              void loadAudioBlob(demoBlob, '示例_A小调五声清音电吉他.wav', 100);
            }}
            className="btn-tactile rounded-md border px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            载入清音示例
          </button>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="关闭音频听扒台"
            className="btn-tactile rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void loadAudioBlob(file, file.name);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Empty Upload Dropzone */}
      {!audioBuffer && !decodingAudio && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) void loadAudioBlob(file, file.name);
          }}
          className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-7 text-center"
          style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-strong)' }}
        >
          <AudioWaveform className="h-7 w-7 text-[var(--text-muted)]" />
          <p className="text-xs text-[var(--text-secondary)]">
            拖拽 MP3 / WAV / OGG / M4A 到这里，或点上方「选择音频文件」开始听扒
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            提示：清音电吉他或单轨片段 AI 识别最准；重失真或整首乐队混音可先用 0.5x–0.75x 变速不变调配合 A-B 循环细听。
          </p>
        </div>
      )}

      {decodingAudio && (
        <div className="flex items-center gap-2 rounded-lg border px-3 py-3 text-xs text-[var(--text-secondary)]" style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}>
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          <span>正在本地解码音频波形…</span>
        </div>
      )}

      {errorMsg && (
        <div
          className="rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--danger)',
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Waveform & AI Action Bar */}
      {audioBuffer && audioUrl && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-[var(--text-primary)]">{audioFileName}</span>
            <span
              className="mono-num text-[11px]"
              style={{ color: selectionTooLong ? 'var(--danger)' : 'var(--text-muted)' }}
            >
              当前框选：{formatTimeSec(selectionStart)} → {formatTimeSec(selectionEnd)}（
              {selectedDuration.toFixed(1)}s{selectionTooLong ? `，超过 ${MAX_TRANSCRIBE_SECONDS}s 上限` : ''}）
            </span>
          </div>

          <AudioWaveformPlayer
            audioBuffer={audioBuffer}
            audioUrl={audioUrl}
            selectionStart={selectionStart}
            selectionEnd={selectionEnd}
            onChangeSelection={(a, b) => {
              setSelectionStart(a);
              setSelectionEnd(b);
            }}
            theme={theme}
          />

          {/* AI Transcribe Trigger + Instant Mapping Parameters */}
          <div
            className="grid grid-cols-1 gap-3 rounded-lg border p-3 md:grid-cols-12"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-center gap-2 md:col-span-5">
              {transcribing ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--danger-soft)',
                    borderColor: 'var(--danger-border)',
                    color: 'var(--danger)',
                  }}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>取消识别 ({progress?.percent ?? 0}%)</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={selectionTooLong}
                  onClick={() => void handleRunAiTranscribe()}
                  className="btn-tactile flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{detectedNotes ? '重新 AI 识别选区' : 'AI 识别此片段'}</span>
                </button>
              )}

              {progress && (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {STAGE_LABEL[progress.stage]}
                </span>
              )}

              {!transcribing && detectedNotes && mappedResult && (
                <span className="flex items-center gap-1 text-[11px] text-[var(--ok)]">
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    已映射 {mappedResult.noteCount} 音 / {mappedResult.measureCount} 小节
                  </span>
                </span>
              )}
            </div>

            {/* Zero-rerun Parameters */}
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 md:col-span-7">
              <label className="space-y-1">
                <span className="block text-[10px] text-[var(--text-muted)]">目标调弦</span>
                <select
                  value={tuningId}
                  onChange={(e) => setTuningId(e.target.value)}
                  className="w-full rounded border px-2 py-1 text-xs text-[var(--text-primary)]"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                >
                  <optgroup label="常用调音">
                    {TUNING_PRESETS.filter((t) => t.group === 'standard').map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Midwest Emo / 特殊调弦">
                    {TUNING_PRESETS.filter((t) => t.group === 'midwest-emo').map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] text-[var(--text-muted)]">把位偏好</span>
                <select
                  value={position}
                  onChange={(e) => setPosition(e.target.value as PositionPreference)}
                  className="w-full rounded border px-2 py-1 text-xs text-[var(--text-primary)]"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                >
                  <option value="open">开放 / 低把位 (0–5品)</option>
                  <option value="mid">中把位 (4–10品)</option>
                  <option value="high">高把位 (9–17品)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] text-[var(--text-muted)]">量化 / 拍号</span>
                <div className="flex gap-1">
                  <select
                    value={quantize}
                    onChange={(e) => setQuantize(Number(e.target.value) as QuantizeDivision)}
                    className="w-1/2 rounded border px-1.5 py-1 text-xs text-[var(--text-primary)]"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                  >
                    <option value={8}>8分</option>
                    <option value={16}>16分</option>
                  </select>
                  <select
                    value={timeSignature}
                    onChange={(e) => setTimeSignature(e.target.value as TimeSignature)}
                    className="w-1/2 rounded border px-1.5 py-1 text-xs text-[var(--text-primary)]"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                  >
                    <option value="4/4">4/4</option>
                    <option value="3/4">3/4</option>
                    <option value="6/8">6/8</option>
                  </select>
                </div>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] text-[var(--text-muted)]">估计 BPM</span>
                <input
                  type="number"
                  min={BPM_MIN}
                  max={BPM_MAX}
                  value={bpmDraft}
                  onChange={(e) => setBpmDraft(e.target.value)}
                  className="mono-num w-full rounded border px-2 py-1 text-xs text-[var(--text-primary)]"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                />
              </label>
            </div>

            {detectedNotes && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px] md:col-span-12" style={{ borderColor: 'var(--border-subtle)' }}>
                <label className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <span>降噪阈值（调高滤杂音，调低保留弱音）：</span>
                  <input
                    type="range"
                    min={0.15}
                    max={0.65}
                    step={0.02}
                    value={minAmplitude}
                    onChange={(e) => setMinAmplitude(Number(e.target.value))}
                    className="w-28 accent-[var(--accent)]"
                  />
                  <span className="mono-num w-8 text-[var(--text-primary)]">{minAmplitude.toFixed(2)}</span>
                </label>
                {manualAlphaTex !== null && (
                  <button
                    type="button"
                    onClick={() => setManualAlphaTex(null)}
                    className="btn-tactile flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>恢复为按参数自动生成</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Draft alphaTex Editor + Live Dual-Staff Score Preview + Save */}
      {activeAlphaTex && (
        <div className="space-y-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="段子名称"
              className="rounded-md border px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-2"
              style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
            />
            <input
              type="text"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              placeholder="风格标签（如 Midwest Emo）"
              className="rounded-md border px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <textarea
            rows={2}
            value={activeAlphaTex}
            onChange={(e) => setManualAlphaTex(e.target.value)}
            aria-label="听扒生成的 alphaTex 草稿"
            className="mono-num w-full rounded-md border px-2.5 py-1.5 text-xs leading-relaxed text-[var(--text-primary)]"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          />

          <Suspense fallback={<div className="h-36 animate-pulse rounded-lg bg-[var(--bg-inset)]" />}>
            <RiffScoreRenderer
              alphaTex={activeAlphaTex}
              tuningId={tuningId}
              bpm={bpm}
              viewMode={viewMode}
              theme={theme}
            />
          </Suspense>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              切换调弦 / 把位偏好 / 量化精度会立即重排下方六线谱，无需重跑 AI 模型。
            </span>
            <button
              type="button"
              onClick={handleSaveToLibrary}
              className="btn-tactile flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ok)', color: '#0d1410' }}
            >
              <Save className="h-3.5 w-3.5" />
              <span>存入段子谱库</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  Bot,
  CalendarPlus,
  Check,
  FileUp,
  Music2,
  Pencil,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { TUNING_PRESETS } from '../lib/musicTheory';
import type { AiAttachment, GuitarRiff, PracticeDrill, ScoreViewMode, ThemeMode } from '../types';
import { RiffEditorForm, type RiffFormData } from './RiffEditorForm';

const RiffScoreRenderer = lazy(() => import('./RiffScoreRenderer'));
const RiffTranscriberPanel = lazy(() =>
  import('./RiffTranscriberPanel').then((m) => ({ default: m.RiffTranscriberPanel })),
);

interface RiffLibraryViewProps {
  riffs: GuitarRiff[];
  onChangeRiffs: (next: GuitarRiff[]) => void;
  theme: ThemeMode;
  onLoadBpmToMetronome: (bpm: number) => void;
  onAddRiffAsDrill: (drill: Omit<PracticeDrill, 'id'>) => void;
  onAskAi: (question: string, attachments: AiAttachment[]) => void;
}

const VIEW_MODES: Array<{ id: ScoreViewMode; label: string }> = [
  { id: 'both', label: '双谱对照 (五线+六线)' },
  { id: 'tab', label: '仅六线谱 (TAB)' },
  { id: 'score', label: '仅五线谱' },
];

export function RiffLibraryView({
  riffs,
  onChangeRiffs,
  theme,
  onLoadBpmToMetronome,
  onAddRiffAsDrill,
  onAskAi,
}: RiffLibraryViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(() => riffs[0]?.id ?? null);
  const [viewMode, setViewMode] = useState<ScoreViewMode>('both');
  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [transcriberOpen, setTranscriberOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [addedDrillToast, setAddedDrillToast] = useState<string | null>(null);
  const [gpPreview, setGpPreview] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [gpImportError, setGpImportError] = useState<string | null>(null);
  const gpInputRef = useRef<HTMLInputElement>(null);

  const selectedRiff = useMemo(
    () => riffs.find((r) => r.id === selectedId) ?? riffs[0] ?? null,
    [riffs, selectedId],
  );

  const selectedTuning = useMemo(
    () => TUNING_PRESETS.find((t) => t.id === selectedRiff?.tuningId) ?? TUNING_PRESETS[0],
    [selectedRiff],
  );

  const handleSaveRiff = (data: RiffFormData) => {
    const now = new Date().toISOString();
    if (editorMode === 'edit' && selectedRiff) {
      const updated = riffs.map((r) =>
        r.id === selectedRiff.id ? { ...r, ...data, updatedAt: now } : r,
      );
      onChangeRiffs(updated);
    } else {
      const created: GuitarRiff = {
        ...data,
        id: `riff-${Date.now()}`,
        createdAt: now,
        updatedAt: now,
      };
      onChangeRiffs([created, ...riffs]);
      setSelectedId(created.id);
    }
    setGpPreview(null);
    setEditorMode('closed');
    setTranscriberOpen(false);
  };

  const handleSaveTranscribedRiff = (data: RiffFormData) => {
    const now = new Date().toISOString();
    const created: GuitarRiff = {
      ...data,
      id: `riff-${Date.now()}`,
      createdAt: now,
      updatedAt: now,
    };
    onChangeRiffs([created, ...riffs]);
    setSelectedId(created.id);
    setGpPreview(null);
    setEditorMode('closed');
    setTranscriberOpen(false);
  };

  const handleDeleteRiff = (id: string) => {
    const next = riffs.filter((r) => r.id !== id);
    onChangeRiffs(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
    }
    setEditorMode('closed');
    setConfirmDeleteId(null);
  };

  const handleSendToDrills = (riff: GuitarRiff) => {
    onAddRiffAsDrill({
      title: `段子：${riff.title}`,
      category: 'song',
      targetMinutes: 10,
      currentBpm: Math.max(40, Math.round(riff.bpm * 0.75)),
      targetBpm: riff.bpm,
      notes: riff.notes || `调弦 ${selectedTuning.shortLabel}，先 75% 速度弹稳再提速。`,
    });
    setAddedDrillToast(riff.id);
    window.setTimeout(() => setAddedDrillToast((c) => (c === riff.id ? null : c)), 1800);
  };

  const handleImportGpFile = async (file: File | undefined) => {
    if (!file) return;
    setGpImportError(null);
    try {
      const buffer = await file.arrayBuffer();
      setGpPreview({ name: file.name, buffer });
      setEditorMode('closed');
      setConfirmDeleteId(null);
    } catch (err) {
      setGpImportError(`读取 .gp 文件失败：${err instanceof Error ? err.message : '无法读取本地文件'}`);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-5 md:p-6">
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">段子谱库</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            收藏视频、教材或 AI 私教给你的吉他段子，随时在六线谱、五线谱和双谱对照间切换。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTranscriberOpen((open) => !open);
              setEditorMode('closed');
            }}
            className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: transcriberOpen ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              borderColor: transcriberOpen ? 'var(--accent-border)' : 'var(--border-subtle)',
              color: transcriberOpen ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <AudioWaveform className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>{transcriberOpen ? '收起听扒台' : '音频听扒台'}</span>
          </button>

          <button
            type="button"
            onClick={() => gpInputRef.current?.click()}
            className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>预览本地 .gp 谱</span>
          </button>
          <input
            ref={gpInputRef}
            type="file"
            accept=".gp,.gp3,.gp4,.gp5,.gpx"
            className="hidden"
            onChange={(e) => {
              void handleImportGpFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => {
              setTranscriberOpen(false);
              setEditorMode((m) => (m === 'create' ? 'closed' : 'create'));
            }}
            className="btn-tactile flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{editorMode === 'create' ? '收起表单' : '新建段子'}</span>
          </button>
        </div>
      </div>

      {gpImportError && (
        <div
          className="rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--danger)',
          }}
        >
          {gpImportError}
        </div>
      )}

      {transcriberOpen && (
        <Suspense
          fallback={
            <div className="h-44 animate-pulse rounded-xl border bg-[var(--bg-panel)]" style={{ borderColor: 'var(--border-subtle)' }} />
          }
        >
          <RiffTranscriberPanel
            theme={theme}
            viewMode={viewMode}
            onSaveRiff={handleSaveTranscribedRiff}
            onClose={() => setTranscriberOpen(false)}
          />
        </Suspense>
      )}

      {editorMode !== 'closed' && (
        <RiffEditorForm
          key={editorMode === 'edit' ? `edit-${selectedRiff?.id ?? 'none'}` : 'create'}
          initial={editorMode === 'edit' ? selectedRiff : null}
          onCancel={() => setEditorMode('closed')}
          onSubmit={handleSaveRiff}
        />
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List */}
        <section className="space-y-2 lg:col-span-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>已收藏段子（{riffs.length}）</span>
            {gpPreview && (
              <button
                type="button"
                onClick={() => setGpPreview(null)}
                className="text-[var(--accent)] hover:underline cursor-pointer"
              >
                退出 .gp 预览
              </button>
            )}
          </div>

          {riffs.length === 0 ? (
            <div
              className="rounded-xl border p-5 text-center text-xs text-[var(--text-muted)]"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              还没有收藏段子。点右上角「新建段子」，或者让 AI 私教把你看中的乐句整理成谱一键存进来。
            </div>
          ) : (
            <div
              className="divide-y rounded-xl border"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              {riffs.map((riff) => {
                const active = !gpPreview && selectedRiff?.id === riff.id;
                const tuning = TUNING_PRESETS.find((t) => t.id === riff.tuningId);
                return (
                  <button
                    key={riff.id}
                    type="button"
                    onClick={() => {
                      setGpPreview(null);
                      setSelectedId(riff.id);
                      setEditorMode('closed');
                      setConfirmDeleteId(null);
                    }}
                    className="btn-tactile flex w-full flex-col gap-1 p-3.5 text-left cursor-pointer"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {riff.title}
                      </span>
                      <span className="mono-num shrink-0 text-xs text-[var(--accent)]">
                        {riff.bpm} BPM
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span>{riff.style}</span>
                      <span>·</span>
                      <span className="mono-num">{tuning?.shortLabel ?? 'E A D G B e'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Score Workspace */}
        <section className="flex flex-col gap-3 lg:col-span-8">
          {/* Notation View Mode Switcher */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            <div
              className="flex rounded-md border p-0.5 text-xs"
              style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
            >
              {VIEW_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className="btn-tactile rounded px-2.5 py-1 font-medium cursor-pointer"
                  style={{
                    backgroundColor: viewMode === m.id ? 'var(--bg-elevated)' : 'transparent',
                    color: viewMode === m.id ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {selectedRiff && !gpPreview && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => onLoadBpmToMetronome(selectedRiff.bpm)}
                  className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Play className="h-3 w-3 text-[var(--accent)]" />
                  <span>同步 {selectedRiff.bpm} BPM</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSendToDrills(selectedRiff)}
                  className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ok-soft)',
                    borderColor: 'var(--ok-border)',
                    color: 'var(--ok)',
                  }}
                >
                  {addedDrillToast === selectedRiff.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>已加入每日练习</span>
                    </>
                  ) : (
                    <>
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>加入每日练习</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onAskAi(
                      `请帮我拆解这个吉他段子「${selectedRiff.title}」的左右手指法、节奏数拍和慢练建议：`,
                      [
                        {
                          id: `riff-ask-${Date.now()}`,
                          type: 'text',
                          label: `段子：${selectedRiff.title}（${selectedTuning.name} · ${selectedRiff.bpm} BPM）`,
                          content: selectedRiff.alphaTex,
                        },
                      ],
                    )
                  }
                  className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>问私教</span>
                </button>
              </div>
            )}
          </div>

          {gpPreview ? (
            <div
              className="space-y-3 rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Music2 className="h-4 w-4 text-[var(--accent)]" />
                  <span className="text-sm font-semibold text-[var(--text-primary)]">{gpPreview.name}</span>
                </div>
                <span className="text-xs text-[var(--text-muted)]">本地 Guitar Pro 临时预览</span>
              </div>
              <Suspense
                fallback={
                  <div className="h-40 animate-pulse rounded-lg bg-[var(--bg-inset)]" />
                }
              >
                <RiffScoreRenderer
                  alphaTex=""
                  tuningId="standard"
                  bpm={90}
                  viewMode={viewMode}
                  theme={theme}
                  gpBuffer={gpPreview.buffer}
                />
              </Suspense>
            </div>
          ) : selectedRiff ? (
            <div
              className="space-y-3 rounded-xl border p-4"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">{selectedRiff.title}</h2>
                  <p className="mono-num mt-0.5 text-xs text-[var(--text-muted)]">
                    {selectedRiff.style} · {selectedTuning.name} · 建议 {selectedRiff.bpm} BPM
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditorMode('edit')}
                    title="编辑段子"
                    aria-label="编辑段子"
                    className="btn-tactile rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {confirmDeleteId === selectedRiff.id ? (
                    <div className="flex items-center gap-1 text-xs">
                      <button
                        type="button"
                        onClick={() => handleDeleteRiff(selectedRiff.id)}
                        className="btn-tactile rounded border px-2 py-0.5 font-semibold cursor-pointer"
                        style={{
                          backgroundColor: 'var(--danger-soft)',
                          borderColor: 'var(--danger-border)',
                          color: 'var(--danger)',
                        }}
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="btn-tactile px-1.5 py-0.5 text-[var(--text-muted)] cursor-pointer"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedRiff.id)}
                      title="删除段子"
                      aria-label="删除段子"
                      className="btn-tactile rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <Suspense
                fallback={
                  <div className="h-44 animate-pulse rounded-lg bg-[var(--bg-inset)]" />
                }
              >
                <RiffScoreRenderer
                  alphaTex={selectedRiff.alphaTex}
                  tuningId={selectedRiff.tuningId}
                  bpm={selectedRiff.bpm}
                  viewMode={viewMode}
                  theme={theme}
                />
              </Suspense>

              {selectedRiff.notes && (
                <p
                  className="rounded-lg border px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]"
                  style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
                >
                  {selectedRiff.notes}
                </p>
              )}
            </div>
          ) : (
            <div
              className="rounded-xl border p-8 text-center text-sm text-[var(--text-muted)]"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              在左侧选择一个段子查看六线谱与五线谱，或新建你的第一个段子。
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

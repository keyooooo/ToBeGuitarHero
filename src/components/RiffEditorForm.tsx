import { useState } from 'react';
import { BPM_MAX, BPM_MIN, parseClampedInt } from '../lib/defaults';
import { TUNING_PRESETS } from '../lib/musicTheory';
import type { GuitarRiff } from '../types';

export type RiffFormData = Omit<GuitarRiff, 'id' | 'createdAt' | 'updatedAt'>;

interface RiffEditorFormProps {
  initial?: GuitarRiff | null;
  onCancel: () => void;
  onSubmit: (data: RiffFormData) => void;
}

export function RiffEditorForm({ initial, onCancel, onSubmit }: RiffEditorFormProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [style, setStyle] = useState(initial?.style ?? 'Midwest Emo');
  const [tuningId, setTuningId] = useState(initial?.tuningId ?? 'standard');
  const [bpmDraft, setBpmDraft] = useState(String(initial?.bpm ?? 90));
  const [alphaTex, setAlphaTex] = useState(
    initial?.alphaTex ?? '5.6.8 8.6.8 5.5.8 7.5.8 5.4.8 7.4.8 5.3.8 7.3.8 |',
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !alphaTex.trim()) return;
    onSubmit({
      title: title.trim(),
      style: style.trim() || '综合',
      tuningId,
      bpm: parseClampedInt(bpmDraft, BPM_MIN, BPM_MAX, initial?.bpm ?? 90),
      alphaTex: alphaTex.trim(),
      notes: notes.trim() || undefined,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border p-4 text-xs"
      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
    >
      <div className="text-sm font-semibold text-[var(--text-primary)]">
        {initial ? '编辑段子谱' : '新建段子谱'}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[var(--text-muted)]">段子名称</span>
          <input
            type="text"
            required
            placeholder="例如：American Football 前奏分解 / 布鲁斯推弦乐句"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>

        <label className="space-y-1">
          <span className="text-[var(--text-muted)]">风格标签</span>
          <input
            type="text"
            placeholder="Midwest Emo / 摇滚 / 基本功"
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="space-y-1 sm:col-span-2">
          <span className="text-[var(--text-muted)]">调弦（自动同步换算五线谱音高）</span>
          <select
            value={tuningId}
            onChange={(e) => setTuningId(e.target.value)}
            className="w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            style={{ borderColor: 'var(--border-subtle)' }}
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
        </label>

        <label className="space-y-1">
          <span className="text-[var(--text-muted)]">建议 BPM</span>
          <input
            type="text"
            inputMode="numeric"
            value={bpmDraft}
            onChange={(e) => setBpmDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
            className="mono-num w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>
      </div>

      <label className="block space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--text-muted)]">谱面代码 (alphaTex)</span>
          <span className="mono-num text-[11px] text-[var(--text-muted)]">
            格式：品格.弦号.时值（如 5.6.8 = 6弦5品八分音符，| 分小节）
          </span>
        </div>
        <textarea
          rows={4}
          required
          value={alphaTex}
          onChange={(e) => setAlphaTex(e.target.value)}
          className="mono-num w-full resize-y rounded-md border bg-[var(--bg-inset)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)]"
          style={{ borderColor: 'var(--border-subtle)' }}
        />
      </label>

      <label className="block space-y-1">
        <span className="text-[var(--text-muted)]">弹奏要点 / 来源备注（可选）</span>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="例如：右手保持清音拨弦，注意 2 弦和 1 弦空弦延音"
          className="w-full rounded-md border bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          style={{ borderColor: 'var(--border-subtle)' }}
        />
      </label>

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="btn-tactile rounded-md px-3 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          取消
        </button>
        <button
          type="submit"
          className="btn-tactile rounded-md px-4 py-1.5 font-semibold cursor-pointer"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
        >
          {initial ? '保存修改' : '保存到谱库'}
        </button>
      </div>
    </form>
  );
}

import { useMemo, useState } from 'react';
import { Bot, Check, Flame, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { clampBpm, createEmptyJournal, parseClampedInt } from '../lib/defaults';
import { buildWeeklyTutorSummary, formatDateKey, type ParsedBackupPayload } from '../lib/storage';
import type { DailyJournalEntry, PracticeDrill } from '../types';
import { JournalPanel } from './JournalPanel';
import { computePracticeStreak, PracticeHeatmap } from './PracticeHeatmap';

interface PracticeDashboardProps {
  drills: PracticeDrill[];
  onChangeDrills: (next: PracticeDrill[]) => void;
  journals: Record<string, DailyJournalEntry>;
  onChangeJournals: (next: Record<string, DailyJournalEntry>) => void;
  journeyStartDate: string;
  currentMetronomeBpm: number;
  activeDrillId: string | null;
  activeTimerRunning: boolean;
  onToggleDrill: (drill: PracticeDrill) => void;
  onDeleteDrillSideEffect: (drillId: string) => void;
  onExportBackupJson: () => string;
  onRestoreBackup: (payload: ParsedBackupPayload) => void;
  onAskTutorWithWeeklySummary: (summaryMarkdown: string) => void;
}

const CATEGORY_LABELS: Record<PracticeDrill['category'], string> = {
  technique: '基本功',
  rhythm: '节奏',
  theory: '乐理指板',
  song: '曲目',
};

interface DrillDraft {
  title: string;
  category: PracticeDrill['category'];
  targetMinutes: string;
  currentBpm: string;
  targetBpm: string;
  notes: string;
}

const EMPTY_DRAFT: DrillDraft = {
  title: '',
  category: 'technique',
  targetMinutes: '5',
  currentBpm: '76',
  targetBpm: '100',
  notes: '',
};

export function PracticeDashboard({
  drills,
  onChangeDrills,
  journals,
  onChangeJournals,
  journeyStartDate,
  currentMetronomeBpm,
  activeDrillId,
  activeTimerRunning,
  onToggleDrill,
  onDeleteDrillSideEffect,
  onExportBackupJson,
  onRestoreBackup,
  onAskTutorWithWeeklySummary,
}: PracticeDashboardProps) {
  const todayKey = formatDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DrillDraft>(EMPTY_DRAFT);
  const [justCheckedId, setJustCheckedId] = useState<string | null>(null);

  const currentJournal: DailyJournalEntry = journals[selectedDate] ?? createEmptyJournal(selectedDate);

  const updateJournal = (dateKey: string, updater: (entry: DailyJournalEntry) => DailyJournalEntry) => {
    const base = journals[dateKey] ?? createEmptyJournal(dateKey);
    const next = updater(base);
    onChangeJournals({
      ...journals,
      [dateKey]: { ...next, updatedAt: new Date().toISOString() },
    });
  };

  const handleLogCompletion = (drill: PracticeDrill) => {
    const usedBpm = activeDrillId === drill.id ? currentMetronomeBpm : drill.currentBpm;
    updateJournal(todayKey, (entry) => ({
      ...entry,
      totalMinutes: entry.totalMinutes + drill.targetMinutes,
      completions: [
        ...entry.completions,
        {
          drillId: drill.id,
          title: drill.title,
          bpm: usedBpm,
          minutes: drill.targetMinutes,
          completedAt: new Date().toISOString(),
        },
      ],
    }));

    if (usedBpm !== drill.currentBpm) {
      onChangeDrills(drills.map((d) => (d.id === drill.id ? { ...d, currentBpm: usedBpm } : d)));
    }
    setSelectedDate(todayKey);
    setJustCheckedId(drill.id);
    window.setTimeout(() => setJustCheckedId((curr) => (curr === drill.id ? null : curr)), 1400);
  };

  const openCreateForm = () => {
    if (formOpen && editingId === null) {
      setFormOpen(false);
      return;
    }
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setFormOpen(true);
  };

  const openEditForm = (drill: PracticeDrill) => {
    setEditingId(drill.id);
    setDraft({
      title: drill.title,
      category: drill.category,
      targetMinutes: String(drill.targetMinutes),
      currentBpm: String(drill.currentBpm),
      targetBpm: String(drill.targetBpm),
      notes: drill.notes ?? '',
    });
    setFormOpen(true);
  };

  const handleSaveDrill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const normalized: Omit<PracticeDrill, 'id'> = {
      title: draft.title.trim(),
      category: draft.category,
      targetMinutes: parseClampedInt(draft.targetMinutes, 1, 180, 5),
      currentBpm: clampBpm(Number(draft.currentBpm)),
      targetBpm: clampBpm(Number(draft.targetBpm)),
      notes: draft.notes.trim() || undefined,
    };

    if (editingId) {
      onChangeDrills(drills.map((d) => (d.id === editingId ? { ...normalized, id: editingId } : d)));
    } else {
      onChangeDrills([...drills, { ...normalized, id: `drill-${Date.now()}` }]);
    }

    setFormOpen(false);
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
  };

  const handleDeleteDrill = (id: string) => {
    onChangeDrills(drills.filter((d) => d.id !== id));
    onDeleteDrillSideEffect(id);
  };

  const streak = useMemo(() => computePracticeStreak(journals), [journals]);
  const totalMinutesAllTime = useMemo(
    () => Object.values(journals).reduce((acc, j) => acc + (j.totalMinutes || 0), 0),
    [journals],
  );
  const todayMinutes = journals[todayKey]?.totalMinutes ?? 0;
  const completedTodayIds = new Set((journals[todayKey]?.completions ?? []).map((c) => c.drillId));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-5 md:p-6">
      <div
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">今日练琴与日报</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            选一项直接联动顶部节拍器与倒计时，练完随手打卡并记下今天的卡点。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div
            className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            <Flame className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="text-[var(--text-secondary)]">连续打卡</span>
            <span className="mono-num font-semibold text-[var(--text-primary)]">{streak} 天</span>
          </div>
          <div
            className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            <span className="text-[var(--text-secondary)]">今日 / 累计</span>
            <span className="mono-num font-semibold text-[var(--ok)]">{todayMinutes}m</span>
            <span className="text-[var(--text-muted)]">/</span>
            <span className="mono-num font-semibold text-[var(--text-primary)]">{totalMinutesAllTime}m</span>
          </div>
          <button
            type="button"
            onClick={() => onAskTutorWithWeeklySummary(buildWeeklyTutorSummary(journals, drills))}
            className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>让 AI 私教点评近 7 天</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Daily Practice Menu */}
        <section className="flex flex-col gap-3 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">每日练习菜单</h2>
            <button
              type="button"
              onClick={openCreateForm}
              className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新增练习项</span>
            </button>
          </div>

          {formOpen && (
            <form
              onSubmit={handleSaveDrill}
              className="space-y-3 rounded-lg border p-3.5"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
            >
              <input
                type="text"
                required
                placeholder="例如：E 小调五声音阶跨弦练习"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <input
                type="text"
                placeholder="练习要点备注（可选，例如：注意护弦与下上交替拨弦）"
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)]">分类</span>
                  <select
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value as PracticeDrill['category'] })}
                    className="w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <option value="technique">基本功</option>
                    <option value="rhythm">节奏</option>
                    <option value="theory">乐理指板</option>
                    <option value="song">曲目</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)]">时长(分)</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={draft.targetMinutes}
                    onChange={(e) => setDraft({ ...draft, targetMinutes: e.target.value })}
                    className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)]">当前 BPM</span>
                  <input
                    type="number"
                    min={40}
                    max={240}
                    value={draft.currentBpm}
                    onChange={(e) => setDraft({ ...draft, currentBpm: e.target.value })}
                    className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)]">目标 BPM</span>
                  <input
                    type="number"
                    min={40}
                    max={240}
                    value={draft.targetBpm}
                    onChange={(e) => setDraft({ ...draft, targetBpm: e.target.value })}
                    className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingId(null);
                  }}
                  className="btn-tactile rounded-md px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="btn-tactile rounded-md px-3 py-1 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  {editingId ? '保存修改' : '加入菜单'}
                </button>
              </div>
            </form>
          )}

          {drills.length === 0 ? (
            <div
              className="rounded-xl border p-6 text-center text-xs text-[var(--text-muted)]"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            >
              练习菜单为空。点右上角「新增练习项」添加你今天的电吉他练习计划。
            </div>
          ) : (
            <div
              className="divide-y rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {drills.map((drill) => {
                const isActive = activeDrillId === drill.id;
                const doneToday = completedTodayIds.has(drill.id);
                const progressPct = Math.min(
                  100,
                  Math.max(8, Math.round((drill.currentBpm / Math.max(1, drill.targetBpm)) * 100)),
                );
                return (
                  <div
                    key={drill.id}
                    className="flex flex-col gap-2.5 p-3.5"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)]">{drill.title}</span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            {CATEGORY_LABELS[drill.category]}
                          </span>
                          {doneToday && (
                            <span
                              className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium ${justCheckedId === drill.id ? 'badge-pop' : ''}`}
                              style={{ backgroundColor: 'var(--ok-soft)', color: 'var(--ok)' }}
                            >
                              <Check className="h-3 w-3" />
                              今日已练
                            </span>
                          )}
                        </div>
                        {drill.notes && <p className="mt-1 text-xs text-[var(--text-muted)]">{drill.notes}</p>}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(drill)}
                          title="编辑练习项"
                          aria-label={`编辑 ${drill.title}`}
                          className="btn-tactile rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDrill(drill.id)}
                          title="删除练习项"
                          aria-label={`删除 ${drill.title}`}
                          className="btn-tactile rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3 text-xs">
                        <span className="mono-num text-[var(--text-secondary)]">
                          {drill.currentBpm} → {drill.targetBpm} BPM
                        </span>
                        <span className="mono-num text-[var(--text-muted)]">{drill.targetMinutes} 分钟</span>
                        <div
                          className="hidden h-1.5 w-20 overflow-hidden rounded-full sm:block"
                          style={{ backgroundColor: 'var(--bg-inset)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleDrill(drill)}
                          className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer"
                          style={{
                            backgroundColor: isActive && activeTimerRunning ? 'var(--accent)' : 'var(--bg-elevated)',
                            borderColor: isActive ? 'var(--accent)' : 'var(--border-strong)',
                            color:
                              isActive && activeTimerRunning
                                ? 'var(--accent-ink)'
                                : isActive
                                  ? 'var(--accent)'
                                  : 'var(--text-primary)',
                          }}
                        >
                          {isActive && activeTimerRunning ? (
                            <>
                              <Pause className="h-3 w-3" />
                              <span>暂停</span>
                            </>
                          ) : isActive ? (
                            <>
                              <Play className="h-3 w-3" />
                              <span>继续练习</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" />
                              <span>载入开练</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLogCompletion(drill)}
                          className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer"
                          style={{
                            backgroundColor: 'var(--ok-soft)',
                            borderColor: 'var(--ok-border)',
                            color: 'var(--ok)',
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>打卡</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Heatmap + Daily Markdown Journal */}
        <section className="flex flex-col gap-5 lg:col-span-6">
          <PracticeHeatmap
            journals={journals}
            journeyStartDate={journeyStartDate}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />
          <JournalPanel
            todayKey={todayKey}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            entry={currentJournal}
            onUpdateEntry={(updater) => updateJournal(selectedDate, updater)}
            onExportBackupJson={onExportBackupJson}
            onRestoreBackup={onRestoreBackup}
          />
        </section>
      </div>
    </div>
  );
}

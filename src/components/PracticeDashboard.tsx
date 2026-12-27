import { useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  Bot,
  Check,
  Download,
  ExternalLink,
  Flame,
  Link2,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { buildWeeklyTutorSummary, exportFullBackupJson, formatDateKey } from '../lib/storage';
import type { DailyJournalEntry, PracticeDrill } from '../types';

interface PracticeDashboardProps {
  drills: PracticeDrill[];
  onChangeDrills: (next: PracticeDrill[]) => void;
  journals: Record<string, DailyJournalEntry>;
  onChangeJournals: (next: Record<string, DailyJournalEntry>) => void;
  currentMetronomeBpm: number;
  activeDrillId: string | null;
  onStartDrill: (drill: PracticeDrill) => void;
  onAskTutorWithWeeklySummary: (summaryMarkdown: string) => void;
}

const CATEGORY_LABELS: Record<PracticeDrill['category'], string> = {
  technique: '基本功',
  rhythm: '节奏',
  theory: '乐理指板',
  song: '曲目',
};

function computeStreak(journals: Record<string, DailyJournalEntry>): number {
  let streak = 0;
  const cursor = new Date();
  const todayKey = formatDateKey(cursor);
  const todayHasActivity =
    (journals[todayKey]?.totalMinutes ?? 0) > 0 || (journals[todayKey]?.completions.length ?? 0) > 0;

  if (!todayHasActivity) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (true) {
    const key = formatDateKey(cursor);
    const entry = journals[key];
    if (entry && (entry.totalMinutes > 0 || entry.completions.length > 0)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function getHeatColor(minutes: number): string {
  if (minutes <= 0) return 'var(--bg-inset)';
  if (minutes < 15) return 'rgba(54, 181, 127, 0.28)';
  if (minutes < 30) return 'rgba(54, 181, 127, 0.52)';
  if (minutes < 45) return 'rgba(54, 181, 127, 0.76)';
  return 'var(--ok)';
}

export function PracticeDashboard({
  drills,
  onChangeDrills,
  journals,
  onChangeJournals,
  currentMetronomeBpm,
  activeDrillId,
  onStartDrill,
  onAskTutorWithWeeklySummary,
}: PracticeDashboardProps) {
  const todayKey = formatDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [journalMode, setJournalMode] = useState<'edit' | 'preview'>('edit');
  const [addingDrill, setAddingDrill] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<PracticeDrill['category']>('technique');
  const [newMinutes, setNewMinutes] = useState(5);
  const [newBpm, setNewBpm] = useState(76);
  const [newTargetBpm, setNewTargetBpm] = useState(100);
  const [newTabUrl, setNewTabUrl] = useState('');
  const [justCheckedId, setJustCheckedId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentJournal: DailyJournalEntry = journals[selectedDate] ?? {
    date: selectedDate,
    totalMinutes: 0,
    completions: [],
    markdown: '',
    tabLinks: [],
    updatedAt: new Date().toISOString(),
  };

  const updateJournal = (dateKey: string, updater: (entry: DailyJournalEntry) => DailyJournalEntry) => {
    const base: DailyJournalEntry = journals[dateKey] ?? {
      date: dateKey,
      totalMinutes: 0,
      completions: [],
      markdown: '',
      tabLinks: [],
      updatedAt: new Date().toISOString(),
    };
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

  const handleAddDrill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created: PracticeDrill = {
      id: `drill-${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory,
      targetMinutes: Math.max(1, newMinutes),
      currentBpm: Math.max(40, Math.min(240, newBpm)),
      targetBpm: Math.max(40, Math.min(240, newTargetBpm)),
    };
    onChangeDrills([...drills, created]);
    setNewTitle('');
    setAddingDrill(false);
  };

  const handleDeleteDrill = (id: string) => {
    onChangeDrills(drills.filter((d) => d.id !== id));
  };

  const handleAddTabLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTabUrl.trim();
    if (!cleaned) return;
    updateJournal(selectedDate, (entry) => ({
      ...entry,
      tabLinks: [...entry.tabLinks, cleaned],
    }));
    setNewTabUrl('');
  };

  const handleExportDayMarkdown = () => {
    const lines = [
      `# 练琴日报 — ${currentJournal.date}`,
      '',
      `- 累计时长：${currentJournal.totalMinutes} 分钟`,
      '',
      '## 完成练习项',
      ...(currentJournal.completions.length > 0
        ? currentJournal.completions.map((c) => `- [x] ${c.title}（${c.bpm} BPM · ${c.minutes} 分钟）`)
        : ['- （暂无打卡项目）']),
      '',
      '## 今日复盘与笔记',
      currentJournal.markdown.trim() || '（暂无文字笔记）',
    ];
    if (currentJournal.tabLinks.length > 0) {
      lines.push('', '## 相关谱子链接', ...currentJournal.tabLinks.map((u) => `- ${u}`));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `guitar-log-${currentJournal.date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBackup = () => {
    const blob = new Blob([exportFullBackupJson()], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tobeguitarhero-backup-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as {
        drills?: PracticeDrill[];
        journals?: Record<string, DailyJournalEntry>;
      };
      if (Array.isArray(parsed.drills)) onChangeDrills(parsed.drills);
      if (parsed.journals && typeof parsed.journals === 'object') onChangeJournals(parsed.journals);
      setImportFeedback('已成功导入备份数据');
    } catch {
      setImportFeedback('导入失败：JSON 格式无效');
    }
    window.setTimeout(() => setImportFeedback(null), 3000);
  };

  const heatmapWeeks = useMemo(() => {
    const weeks: Array<Array<{ date: string; minutes: number }>> = [];
    const today = new Date();
    const totalDays = 16 * 7; // 16 weeks
    const start = new Date(today);
    start.setDate(today.getDate() - totalDays + 1);
    // Align start to Monday
    const dayOfWeek = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - dayOfWeek);

    const cursor = new Date(start);
    while (cursor <= today) {
      const col: Array<{ date: string; minutes: number }> = [];
      for (let i = 0; i < 7; i++) {
        const key = formatDateKey(cursor);
        const mins = journals[key]?.totalMinutes ?? 0;
        col.push({ date: key, minutes: mins });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(col);
    }
    return weeks;
  }, [journals]);

  const streak = useMemo(() => computeStreak(journals), [journals]);
  const totalMinutesAllTime = useMemo(
    () => Object.values(journals).reduce((acc, j) => acc + (j.totalMinutes || 0), 0),
    [journals],
  );
  const todayMinutes = journals[todayKey]?.totalMinutes ?? 0;
  const completedTodayIds = new Set((journals[todayKey]?.completions ?? []).map((c) => c.drillId));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-5 md:p-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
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

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Daily Practice Menu */}
        <section className="flex flex-col gap-3 lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">每日练习菜单</h2>
            <button
              type="button"
              onClick={() => setAddingDrill((v) => !v)}
              className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新增练习项</span>
            </button>
          </div>

          {addingDrill && (
            <form
              onSubmit={handleAddDrill}
              className="space-y-3 rounded-lg border p-3.5"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
            >
              <input
                type="text"
                required
                placeholder="例如：E 小调五声音阶跨弦练习"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full rounded-md border bg-[var(--bg-inset)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)]">分类</span>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as PracticeDrill['category'])}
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
                    max={90}
                    value={newMinutes}
                    onChange={(e) => setNewMinutes(Number(e.target.value))}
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
                    value={newBpm}
                    onChange={(e) => setNewBpm(Number(e.target.value))}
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
                    value={newTargetBpm}
                    onChange={(e) => setNewTargetBpm(Number(e.target.value))}
                    className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddingDrill(false)}
                  className="btn-tactile rounded-md px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="btn-tactile rounded-md px-3 py-1 text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  加入菜单
                </button>
              </div>
            </form>
          )}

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
                      {drill.notes && (
                        <p className="mt-1 text-xs text-[var(--text-muted)]">{drill.notes}</p>
                      )}
                    </div>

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
                        onClick={() => onStartDrill(drill)}
                        className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-elevated)',
                          borderColor: isActive ? 'var(--accent)' : 'var(--border-strong)',
                          color: isActive ? 'var(--accent-ink)' : 'var(--text-primary)',
                        }}
                      >
                        <Play className="h-3 w-3" />
                        <span>{isActive ? '练习中' : '载入开练'}</span>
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
        </section>

        {/* Right Column: Heatmap + Markdown Journal */}
        <section className="flex flex-col gap-5 lg:col-span-6">
          {/* Practice Heatmap */}
          <div
            className="rounded-xl border p-4"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">近 16 周练琴热力图</h2>
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <span>少</span>
                {[0, 10, 20, 35, 50].map((m) => (
                  <span
                    key={m}
                    className="h-2.5 w-2.5 rounded-[2px]"
                    style={{
                      backgroundColor: getHeatColor(m),
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                ))}
                <span>多</span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="inline-flex gap-1">
                {heatmapWeeks.map((week, wi) => (
                  <div key={wi} className="flex flex-col gap-1">
                    {week.map((day) => {
                      const selected = day.date === selectedDate;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => setSelectedDate(day.date)}
                          title={`${day.date}：${day.minutes} 分钟`}
                          aria-label={`${day.date} 练习 ${day.minutes} 分钟`}
                          className="h-3.5 w-3.5 rounded-[3px] cursor-pointer"
                          style={{
                            backgroundColor: getHeatColor(day.minutes),
                            border: selected
                              ? '1.5px solid var(--accent)'
                              : '1px solid var(--border-subtle)',
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Daily Journal & Tab Links */}
          <div
            className="flex flex-1 flex-col rounded-xl border p-4"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">练琴日报</h2>
                <span
                  className="mono-num rounded border px-2 py-0.5 text-xs text-[var(--text-secondary)]"
                  style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
                >
                  {selectedDate}
                </span>
                {selectedDate !== todayKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayKey)}
                    className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    回到今天
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div
                  className="flex rounded-md border p-0.5 text-xs"
                  style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setJournalMode('edit')}
                    className="rounded px-2 py-0.5 cursor-pointer"
                    style={{
                      backgroundColor: journalMode === 'edit' ? 'var(--bg-elevated)' : 'transparent',
                      color: journalMode === 'edit' ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalMode('preview')}
                    className="rounded px-2 py-0.5 cursor-pointer"
                    style={{
                      backgroundColor: journalMode === 'preview' ? 'var(--bg-elevated)' : 'transparent',
                      color: journalMode === 'preview' ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    预览
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleExportDayMarkdown}
                  title="导出当天 Markdown 日报"
                  className="btn-tactile flex h-7 items-center gap-1 rounded border px-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>MD</span>
                </button>
              </div>
            </div>

            {/* Completed items summary for selectedDate */}
            {currentJournal.completions.length > 0 && (
              <div
                className="mb-3 flex flex-wrap gap-1.5 rounded-lg border p-2.5 text-xs"
                style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
              >
                {currentJournal.completions.map((c, idx) => (
                  <span
                    key={`${c.drillId}-${idx}`}
                    className="mono-num rounded border px-2 py-0.5 text-[var(--text-secondary)]"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    {c.title} · {c.bpm} BPM · {c.minutes}m
                  </span>
                ))}
              </div>
            )}

            {/* Markdown editor / preview */}
            {journalMode === 'edit' ? (
              <textarea
                rows={7}
                value={currentJournal.markdown}
                onChange={(e) =>
                  updateJournal(selectedDate, (entry) => ({ ...entry, markdown: e.target.value }))
                }
                placeholder={`记录 ${selectedDate} 的练琴手感与卡点（支持 Markdown）...\n例如：\n- 爬格子 76 BPM 小指开始稳了，但 4 弦换 5 弦还是有点碰弦\n- 今天向 AI 问明白了 A 小调五声音阶和 C 大调的关系`}
                className="min-h-40 w-full flex-1 resize-y rounded-lg border bg-[var(--bg-inset)] p-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            ) : (
              <div
                className="studio-prose min-h-40 flex-1 overflow-y-auto rounded-lg border bg-[var(--bg-inset)] p-3.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {currentJournal.markdown.trim() ? (
                  <ReactMarkdown>{currentJournal.markdown}</ReactMarkdown>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">这一天还没有写文字复盘。</p>
                )}
              </div>
            )}

            {/* Tab Links */}
            <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <form onSubmit={handleAddTabLink} className="flex gap-2">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    type="url"
                    value={newTabUrl}
                    onChange={(e) => setNewTabUrl(e.target.value)}
                    placeholder="贴一个今天在练的谱子/视频链接（回车保存）"
                    className="w-full rounded-md border bg-[var(--bg-inset)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </div>
                <button
                  type="submit"
                  className="btn-tactile rounded-md border px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  添加
                </button>
              </form>
              {currentJournal.tabLinks.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {currentJournal.tabLinks.map((url, idx) => (
                    <a
                      key={idx}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex max-w-full items-center gap-1 rounded border px-2 py-0.5 text-xs hover:underline"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="max-w-52 truncate">{url}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Data Backup Bar */}
            <div
              className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-[var(--text-muted)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span>数据仅保存在本机浏览器，支持随时备份。</span>
              <div className="flex items-center gap-2">
                {importFeedback && <span className="text-[var(--ok)]">{importFeedback}</span>}
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="btn-tactile flex items-center gap-1 rounded border px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  <Download className="h-3 w-3" />
                  <span>导出备份</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-tactile flex items-center gap-1 rounded border px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  <Upload className="h-3 w-3" />
                  <span>导入备份</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportBackup(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDateKey } from '../lib/storage';
import type { DailyJournalEntry } from '../types';

interface PracticeHeatmapProps {
  journals: Record<string, DailyJournalEntry>;
  journeyStartDate: string;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
}

const DAYS_PER_WINDOW = 30;

export function parseDateKeyUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function diffDaysUtc(startKey: string, endKey: string): number {
  return Math.round((parseDateKeyUtcMs(endKey) - parseDateKeyUtcMs(startKey)) / 86400000);
}

export function computeWindowIndexForDate(startKey: string, targetKey: string): number {
  const diff = Math.max(0, diffDaysUtc(startKey, targetKey));
  return Math.floor(diff / DAYS_PER_WINDOW);
}

function addDaysUtcToLocalDate(startKey: string, offsetDays: number): Date {
  const ms = parseDateKeyUtcMs(startKey) + offsetDays * 86400000;
  const utc = new Date(ms);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

export function buildMonthlyHeatmapWindow(params: {
  startDateKey: string;
  todayKey: string;
  windowIndex: number;
  journals: Record<string, DailyJournalEntry>;
}) {
  const { startDateKey, todayKey, windowIndex, journals } = params;
  const baseOffset = windowIndex * DAYS_PER_WINDOW;
  const days: Array<{
    date: string;
    dayNum: number;
    monthDayLabel: string;
    minutes: number;
    isFuture: boolean;
    isToday: boolean;
  }> = [];

  for (let i = 0; i < DAYS_PER_WINDOW; i++) {
    const d = addDaysUtcToLocalDate(startDateKey, baseOffset + i);
    const key = formatDateKey(d);
    days.push({
      date: key,
      dayNum: baseOffset + i + 1,
      monthDayLabel: `${d.getMonth() + 1}/${d.getDate()}`,
      minutes: journals[key]?.totalMinutes ?? 0,
      isFuture: key > todayKey,
      isToday: key === todayKey,
    });
  }

  return {
    days,
    rangeLabel: `${days[0].monthDayLabel} – ${days[days.length - 1].monthDayLabel}`,
  };
}

export function computePracticeStreak(journals: Record<string, DailyJournalEntry>): number {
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

function getHeatColors(minutes: number, isFuture: boolean): { bg: string; fg: string } {
  if (isFuture) return { bg: 'var(--heat-future)', fg: 'var(--text-muted)' };
  if (minutes <= 0) return { bg: 'var(--heat-0)', fg: 'var(--text-secondary)' };
  if (minutes < 15) return { bg: 'var(--heat-1)', fg: 'var(--heat-ink-1)' };
  if (minutes < 30) return { bg: 'var(--heat-2)', fg: 'var(--heat-ink-2)' };
  if (minutes < 45) return { bg: 'var(--heat-3)', fg: 'var(--heat-ink-3)' };
  return { bg: 'var(--heat-4)', fg: 'var(--heat-ink-4)' };
}

export function PracticeHeatmap({
  journals,
  journeyStartDate,
  selectedDate,
  onSelectDate,
}: PracticeHeatmapProps) {
  const todayKey = formatDateKey();

  const effectiveStartKey = useMemo(() => {
    const activeDates = Object.keys(journals)
      .filter((k) => (journals[k]?.totalMinutes ?? 0) > 0 || (journals[k]?.completions.length ?? 0) > 0)
      .sort();
    const earliestLog = activeDates[0];
    if (earliestLog && earliestLog < journeyStartDate) return earliestLog;
    return journeyStartDate;
  }, [journals, journeyStartDate]);

  const currentWindowForToday = useMemo(
    () => computeWindowIndexForDate(effectiveStartKey, todayKey),
    [effectiveStartKey, todayKey],
  );

  const [windowIndex, setWindowIndex] = useState<number>(currentWindowForToday);

  // Keep visible month synced when start date changes (e.g. backup import) or user jumps to selectedDate
  useEffect(() => {
    const targetWindow = Math.min(
      currentWindowForToday,
      computeWindowIndexForDate(effectiveStartKey, selectedDate),
    );
    setWindowIndex(targetWindow);
  }, [effectiveStartKey, currentWindowForToday, selectedDate]);

  const { days, rangeLabel } = useMemo(
    () =>
      buildMonthlyHeatmapWindow({
        startDateKey: effectiveStartKey,
        todayKey,
        windowIndex,
        journals,
      }),
    [effectiveStartKey, todayKey, windowIndex, journals],
  );

  const activeDaysInWindow = days.filter((d) => !d.isFuture && d.minutes > 0).length;

  return (
    <div
      className="rounded-xl border p-4"
      style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            第 {windowIndex + 1} 个月练琴进度
          </h2>
          <span className="mono-num text-xs text-[var(--text-muted)]">{rangeLabel}</span>
          {windowIndex !== currentWindowForToday && (
            <button
              type="button"
              onClick={() => setWindowIndex(currentWindowForToday)}
              className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
            >
              回到本月
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
            <span>少</span>
            {[0, 10, 20, 35, 50].map((m) => (
              <span
                key={m}
                className="h-2.5 w-2.5 rounded-[2px]"
                style={{
                  backgroundColor: getHeatColors(m, false).bg,
                  border: '1px solid var(--border-subtle)',
                }}
              />
            ))}
            <span>多</span>
          </div>

          <div
            className="flex items-center rounded border"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              disabled={windowIndex <= 0}
              onClick={() => setWindowIndex((w) => Math.max(0, w - 1))}
              aria-label="上一个月"
              className="btn-tactile flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={windowIndex >= currentWindowForToday}
              onClick={() => setWindowIndex((w) => Math.min(currentWindowForToday, w + 1))}
              aria-label="下一个月"
              className="btn-tactile flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
        {days.map((day) => {
          const selected = day.date === selectedDate;
          const colors = getHeatColors(day.minutes, day.isFuture);
          return (
            <button
              key={day.date}
              type="button"
              disabled={day.isFuture}
              onClick={() => onSelectDate(day.date)}
              title={
                day.isFuture
                  ? `${day.date}（Day ${day.dayNum} · 尚未到来）`
                  : `${day.date}（Day ${day.dayNum}）：${day.minutes} 分钟`
              }
              aria-label={`${day.date} 练习 ${day.minutes} 分钟`}
              className="btn-tactile mono-num flex h-9 flex-col items-center justify-center rounded-md text-[10px] leading-tight cursor-pointer disabled:cursor-default"
              style={{
                backgroundColor: colors.bg,
                border: selected
                  ? '1.5px solid var(--accent)'
                  : day.isToday
                    ? '1.5px solid var(--text-primary)'
                    : day.isFuture
                      ? '1px dashed var(--border-subtle)'
                      : '1px solid var(--border-subtle)',
                color: colors.fg,
                opacity: day.isFuture ? 0.55 : 1,
              }}
            >
              <span className="font-medium">{day.monthDayLabel}</span>
              {day.minutes > 0 ? (
                <span className="text-[9px] font-medium">{day.minutes}m</span>
              ) : day.isToday ? (
                <span className="text-[9px] font-semibold">今</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span>启程日：{effectiveStartKey}</span>
        <span>本 30 天已练 {activeDaysInWindow} 天</span>
      </div>
    </div>
  );
}

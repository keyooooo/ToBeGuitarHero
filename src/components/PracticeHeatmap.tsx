import { useMemo, useState } from 'react';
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

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function buildMonthlyHeatmapWindow(params: {
  startDateKey: string;
  todayKey: string;
  windowIndex: number;
  journals: Record<string, DailyJournalEntry>;
}) {
  const { startDateKey, todayKey, windowIndex, journals } = params;
  const anchor = parseDateKey(startDateKey);
  const windowStart = addDays(anchor, windowIndex * DAYS_PER_WINDOW);
  const days: Array<{
    date: string;
    dayNum: number;
    monthDayLabel: string;
    minutes: number;
    isFuture: boolean;
    isToday: boolean;
  }> = [];

  for (let i = 0; i < DAYS_PER_WINDOW; i++) {
    const d = addDays(windowStart, i);
    const key = formatDateKey(d);
    days.push({
      date: key,
      dayNum: windowIndex * DAYS_PER_WINDOW + i + 1,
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

function getHeatColor(minutes: number, isFuture: boolean): string {
  if (isFuture) return 'var(--heat-future)';
  if (minutes <= 0) return 'var(--heat-0)';
  if (minutes < 15) return 'var(--heat-1)';
  if (minutes < 30) return 'var(--heat-2)';
  if (minutes < 45) return 'var(--heat-3)';
  return 'var(--heat-4)';
}

export function PracticeHeatmap({
  journals,
  journeyStartDate,
  selectedDate,
  onSelectDate,
}: PracticeHeatmapProps) {
  const todayKey = formatDateKey();

  // Compute earliest start date (either stored journeyStartDate or earliest existing log)
  const effectiveStartKey = useMemo(() => {
    const activeDates = Object.keys(journals)
      .filter((k) => (journals[k]?.totalMinutes ?? 0) > 0 || (journals[k]?.completions.length ?? 0) > 0)
      .sort();
    const earliestLog = activeDates[0];
    if (earliestLog && earliestLog < journeyStartDate) return earliestLog;
    return journeyStartDate;
  }, [journals, journeyStartDate]);

  const currentWindowForToday = useMemo(() => {
    const startMs = parseDateKey(effectiveStartKey).getTime();
    const todayMs = parseDateKey(todayKey).getTime();
    const diffDays = Math.max(0, Math.floor((todayMs - startMs) / 86400000));
    return Math.floor(diffDays / DAYS_PER_WINDOW);
  }, [effectiveStartKey, todayKey]);

  const [windowIndex, setWindowIndex] = useState<number>(currentWindowForToday);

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
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
            <span>少</span>
            {[0, 10, 20, 35, 50].map((m) => (
              <span
                key={m}
                className="h-2.5 w-2.5 rounded-[2px]"
                style={{
                  backgroundColor: getHeatColor(m, false),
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
              onClick={() => setWindowIndex((w) => w + 1)}
              aria-label="下一个月"
              className="btn-tactile flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
        {days.map((day) => {
          const selected = day.date === selectedDate;
          const bg = getHeatColor(day.minutes, day.isFuture);
          const highIntensity = !day.isFuture && day.minutes >= 30;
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
                backgroundColor: bg,
                border: selected
                  ? '1.5px solid var(--accent)'
                  : day.isToday
                    ? '1.5px solid var(--text-primary)'
                    : day.isFuture
                      ? '1px dashed var(--border-subtle)'
                      : '1px solid var(--border-subtle)',
                color: day.isFuture
                  ? 'var(--text-muted)'
                  : highIntensity
                    ? '#ffffff'
                    : 'var(--text-secondary)',
                opacity: day.isFuture ? 0.55 : 1,
              }}
            >
              <span className="font-medium">{day.monthDayLabel}</span>
              {day.minutes > 0 ? (
                <span className="text-[9px] opacity-90">{day.minutes}m</span>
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

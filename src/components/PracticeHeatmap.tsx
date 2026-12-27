import { useMemo } from 'react';
import { formatDateKey } from '../lib/storage';
import type { DailyJournalEntry } from '../types';

interface PracticeHeatmapProps {
  journals: Record<string, DailyJournalEntry>;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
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

function getHeatColor(minutes: number): string {
  if (minutes <= 0) return 'var(--bg-inset)';
  if (minutes < 15) return 'rgba(54, 181, 127, 0.28)';
  if (minutes < 30) return 'rgba(54, 181, 127, 0.52)';
  if (minutes < 45) return 'rgba(54, 181, 127, 0.76)';
  return 'var(--ok)';
}

export function PracticeHeatmap({
  journals,
  selectedDate,
  onSelectDate,
}: PracticeHeatmapProps) {
  const heatmapWeeks = useMemo(() => {
    const weeks: Array<Array<{ date: string; minutes: number }>> = [];
    const today = new Date();
    const totalDays = 16 * 7;
    const start = new Date(today);
    start.setDate(today.getDate() - totalDays + 1);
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

  return (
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
                    onClick={() => onSelectDate(day.date)}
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
  );
}

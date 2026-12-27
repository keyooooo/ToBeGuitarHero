import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { parseClampedInt } from '../lib/defaults';
import type { DrumPattern, MetronomeConfig, Subdivision, TimeSignature } from '../types';

interface TransportAdvancedPopoverProps {
  config: MetronomeConfig;
  onChangeConfig: (next: MetronomeConfig) => void;
}

const PATTERN_OPTIONS: Array<{ id: DrumPattern; label: string }> = [
  { id: 'click', label: '纯节拍' },
  { id: 'rock', label: '摇滚鼓' },
  { id: 'funk', label: '放克鼓' },
  { id: 'blues', label: '布鲁斯' },
];

const SUB_OPTIONS: Array<{ value: Subdivision; label: string }> = [
  { value: 1, label: '1/4' },
  { value: 2, label: '1/8' },
  { value: 3, label: '三连' },
  { value: 4, label: '1/16' },
];

export function TransportAdvancedPopover({
  config,
  onChangeConfig,
}: TransportAdvancedPopoverProps) {
  const [maxBpmDraft, setMaxBpmDraft] = useState(String(config.speedTrainer.maxBpm));

  useEffect(() => {
    setMaxBpmDraft(String(config.speedTrainer.maxBpm));
  }, [config.speedTrainer.maxBpm]);

  const commitMaxBpm = () => {
    const nextMax = parseClampedInt(maxBpmDraft, 50, 240, config.speedTrainer.maxBpm);
    onChangeConfig({
      ...config,
      speedTrainer: { ...config.speedTrainer, maxBpm: nextMax },
    });
    setMaxBpmDraft(String(nextMax));
  };
  return (
    <div
      className="fixed right-4 top-16 z-50 w-80 rounded-xl border p-4"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      <div className="space-y-4">
        {/* Compact-viewport rhythm controls (hidden in top bar below xl) */}
        <div className="space-y-2.5 xl:hidden">
          <div>
            <div className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">节拍音色 / 鼓点</div>
            <div className="grid grid-cols-4 gap-1">
              {PATTERN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeConfig({ ...config, pattern: opt.id })}
                  className="btn-tactile rounded border py-1 text-xs cursor-pointer"
                  style={{
                    backgroundColor: config.pattern === opt.id ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    borderColor: config.pattern === opt.id ? 'var(--accent-border)' : 'var(--border-subtle)',
                    color: config.pattern === opt.id ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>拍号</span>
              <select
                value={config.timeSignature}
                onChange={(e) => onChangeConfig({ ...config, timeSignature: e.target.value as TimeSignature })}
                className="mono-num rounded border bg-[var(--bg-inset)] px-2 py-1 text-xs text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4</option>
                <option value="6/8">6/8</option>
              </select>
            </label>

            {config.pattern === 'click' && (
              <div className="flex items-center gap-1">
                {SUB_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, subdivision: opt.value })}
                    className="btn-tactile mono-num rounded border px-1.5 py-0.5 text-[11px] cursor-pointer"
                    style={{
                      backgroundColor: config.subdivision === opt.value ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      borderColor: config.subdivision === opt.value ? 'var(--accent-border)' : 'var(--border-subtle)',
                      color: config.subdivision === opt.value ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="h-px" style={{ backgroundColor: 'var(--border-subtle)' }} />
        </div>

        {/* Volume */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              {config.volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              输出音量（蓝牙音箱混音）
            </span>
            <span className="mono-num text-[var(--text-muted)]">
              {config.volume === 0 ? '已静音' : `${Math.round(config.volume * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={config.volume}
            onChange={(e) => onChangeConfig({ ...config, volume: Number(e.target.value) })}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--border-subtle)' }} />

        {/* Speed Trainer */}
        <div className="space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              自动递进提速 (Speed Trainer)
            </span>
            <input
              type="checkbox"
              checked={config.speedTrainer.enabled}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  speedTrainer: { ...config.speedTrainer, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">每几小节</span>
              <input
                type="number"
                min={1}
                max={32}
                value={config.speedTrainer.everyBars}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    speedTrainer: {
                      ...config.speedTrainer,
                      everyBars: parseClampedInt(e.target.value, 1, 32, config.speedTrainer.everyBars),
                    },
                  })
                }
                className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">递增 BPM</span>
              <input
                type="number"
                min={1}
                max={20}
                value={config.speedTrainer.stepBpm}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    speedTrainer: {
                      ...config.speedTrainer,
                      stepBpm: parseClampedInt(e.target.value, 1, 20, config.speedTrainer.stepBpm),
                    },
                  })
                }
                className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">上限 BPM</span>
              <input
                type="text"
                inputMode="numeric"
                value={maxBpmDraft}
                onChange={(e) => setMaxBpmDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                onBlur={commitMaxBpm}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitMaxBpm();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--border-subtle)' }} />

        {/* Gap Click */}
        <div className="space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              静音小节训练 (Gap Click)
            </span>
            <input
              type="checkbox"
              checked={config.gapClick.enabled}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  gapClick: { ...config.gapClick, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">发声小节数</span>
              <input
                type="number"
                min={1}
                max={16}
                value={config.gapClick.playBars}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    gapClick: {
                      ...config.gapClick,
                      playBars: parseClampedInt(e.target.value, 1, 16, config.gapClick.playBars),
                    },
                  })
                }
                className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">静音小节数</span>
              <input
                type="number"
                min={1}
                max={8}
                value={config.gapClick.muteBars}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    gapClick: {
                      ...config.gapClick,
                      muteBars: parseClampedInt(e.target.value, 1, 8, config.gapClick.muteBars),
                    },
                  })
                }
                className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

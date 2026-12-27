import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Settings,
  SlidersHorizontal,
  Sun,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { BeatTickEvent } from '../lib/audioEngine';
import type { DrumPattern, MetronomeConfig, Subdivision, ThemeMode, TimeSignature } from '../types';

interface TransportBarProps {
  config: MetronomeConfig;
  onChangeConfig: (next: MetronomeConfig) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  lastBeat: BeatTickEvent | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  aiOpen: boolean;
  onToggleAi: () => void;
  onOpenSettings: () => void;
  activeTimer: {
    drillTitle: string;
    remainingSeconds: number;
    running: boolean;
  } | null;
  onToggleTimerPause: () => void;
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

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TransportBar({
  config,
  onChangeConfig,
  isPlaying,
  onTogglePlay,
  lastBeat,
  theme,
  onToggleTheme,
  aiOpen,
  onToggleAi,
  onOpenSettings,
  activeTimer,
  onToggleTimerPause,
}: TransportBarProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const tapTimesRef = useRef<number[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!advancedOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setAdvancedOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [advancedOpen]);

  const setBpm = (bpm: number) => {
    const clamped = Math.max(40, Math.min(240, Math.round(bpm)));
    onChangeConfig({ ...config, bpm: clamped });
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2200);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) {
        sum += recent[i] - recent[i - 1];
      }
      const avgMs = sum / (recent.length - 1);
      if (avgMs > 0) {
        setBpm(60000 / avgMs);
      }
    }
  };

  const beatsCount = config.timeSignature === '3/4' ? 3 : config.timeSignature === '6/8' ? 6 : 4;
  const activeBeat = isPlaying && lastBeat ? lastBeat.beatIndex : -1;
  const isMutedGap = isPlaying && Boolean(lastBeat?.isMutedGap);

  return (
    <header
      className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3.5 select-none"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Left: Brand & Play Transport */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 pr-1">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-md border"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
            aria-hidden="true"
          >
            <Activity className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">
            ToBeGuitarHero
          </span>
        </div>

        <div className="h-5 w-px" style={{ backgroundColor: 'var(--border-subtle)' }} />

        {/* Play / Pause */}
        <button
          type="button"
          onClick={onTogglePlay}
          title="启停节拍器 (空格 Space)"
          className="btn-tactile flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold cursor-pointer"
          style={{
            backgroundColor: isPlaying ? 'var(--accent)' : 'var(--bg-elevated)',
            color: isPlaying ? 'var(--accent-ink)' : 'var(--text-primary)',
            border: `1px solid ${isPlaying ? 'var(--accent)' : 'var(--border-strong)'}`,
          }}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          <span className="hidden md:inline">{isPlaying ? '停止' : '开拍'}</span>
        </button>

        {/* BPM Cluster */}
        <div
          className="flex items-center rounded-md border"
          style={{
            backgroundColor: 'var(--bg-inset)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => setBpm(config.bpm - 2)}
            aria-label="降低 BPM"
            className="btn-tactile flex h-8 w-7 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-baseline gap-1 px-1.5">
            <input
              type="number"
              min={40}
              max={240}
              value={config.bpm}
              onChange={(e) => setBpm(Number(e.target.value) || config.bpm)}
              aria-label="BPM 数值"
              className="mono-num w-11 bg-transparent text-center text-sm font-semibold text-[var(--text-primary)] focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="text-[11px] font-medium text-[var(--text-muted)]">BPM</span>
          </div>
          <button
            type="button"
            onClick={() => setBpm(config.bpm + 2)}
            aria-label="提高 BPM"
            className="btn-tactile flex h-8 w-7 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleTapTempo}
          title="连续点击测速"
          className="btn-tactile hidden h-8 items-center rounded-md border px-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:flex cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          Tap
        </button>

        {/* Beat LEDs */}
        <div
          className="hidden items-center gap-1.5 rounded-md border px-2.5 py-1.5 lg:flex"
          style={{
            backgroundColor: 'var(--bg-inset)',
            borderColor: isMutedGap ? 'var(--accent-border)' : 'var(--border-subtle)',
          }}
          title={isMutedGap ? '当前为静音小节（测试内稳节奏）' : '实时拍点指示灯'}
        >
          {Array.from({ length: beatsCount }).map((_, idx) => {
            const lit = activeBeat === idx;
            const isFirst = idx === 0 && config.accentFirstBeat;
            const dotColor = lit
              ? isMutedGap
                ? 'var(--text-muted)'
                : isFirst
                  ? 'var(--danger)'
                  : 'var(--accent)'
              : 'var(--border-strong)';
            return (
              <span
                key={idx}
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor: dotColor,
                  transform: lit ? 'scale(1.22)' : 'scale(1)',
                  transition: 'transform 90ms var(--ease-out), background-color 90ms var(--ease-out)',
                }}
              />
            );
          })}
          <span className="mono-num ml-1 text-[11px] text-[var(--text-muted)]">
            {isPlaying ? (isMutedGap ? '静音' : `B${lastBeat?.barNumber ?? 1}`) : config.timeSignature}
          </span>
        </div>
      </div>

      {/* Center: Groove Pattern & Subdivision */}
      <div className="hidden items-center gap-2 xl:flex">
        <div
          className="flex items-center rounded-md border p-0.5"
          style={{
            backgroundColor: 'var(--bg-inset)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {PATTERN_OPTIONS.map((opt) => {
            const active = config.pattern === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeConfig({ ...config, pattern: opt.id })}
                className="btn-tactile rounded px-2.5 py-1 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <select
          aria-label="拍号"
          value={config.timeSignature}
          onChange={(e) => onChangeConfig({ ...config, timeSignature: e.target.value as TimeSignature })}
          className="mono-num rounded-md border px-2 py-1.5 text-xs font-medium leading-tight text-[var(--text-primary)] cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <option value="4/4">4/4</option>
          <option value="3/4">3/4</option>
          <option value="6/8">6/8</option>
        </select>

        {config.pattern === 'click' && (
          <div
            className="flex items-center rounded-md border p-0.5"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {SUB_OPTIONS.map((opt) => {
              const active = config.subdivision === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeConfig({ ...config, subdivision: opt.value })}
                  className="btn-tactile mono-num rounded px-2 py-1 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Advanced Rhythm Popover, Timer, Theme, Settings, AI Tutor */}
      <div className="flex items-center gap-2">
        {activeTimer && (
          <button
            type="button"
            onClick={onToggleTimerPause}
            title={`当前练习：${activeTimer.drillTitle}（点击暂停/继续）`}
            className="btn-tactile hidden items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs md:flex cursor-pointer"
            style={{
              backgroundColor: activeTimer.running ? 'var(--ok-soft)' : 'var(--bg-elevated)',
              borderColor: activeTimer.running ? 'var(--ok-border)' : 'var(--border-subtle)',
              color: activeTimer.running ? 'var(--ok)' : 'var(--text-secondary)',
            }}
          >
            <Timer className="h-3.5 w-3.5" />
            <span className="max-w-28 truncate">{activeTimer.drillTitle}</span>
            <span className="mono-num font-semibold">{formatTimer(activeTimer.remainingSeconds)}</span>
          </button>
        )}

        {/* Advanced Metronome Popover Trigger */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            title="自动提速、静音小节与音量设置"
            className="btn-tactile flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium cursor-pointer"
            style={{
              backgroundColor:
                config.speedTrainer.enabled || config.gapClick.enabled || advancedOpen
                  ? 'var(--accent-soft)'
                  : 'var(--bg-elevated)',
              borderColor:
                config.speedTrainer.enabled || config.gapClick.enabled || advancedOpen
                  ? 'var(--accent-border)'
                  : 'var(--border-subtle)',
              color:
                config.speedTrainer.enabled || config.gapClick.enabled
                  ? 'var(--accent)'
                  : 'var(--text-secondary)',
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">提速 / 静音</span>
          </button>

          {advancedOpen && (
            <div
              className="fixed right-4 top-16 z-50 w-80 rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-popover)',
              }}
            >
              <div className="space-y-4">
                {/* Mobile/small screen pattern selector */}
                <div className="xl:hidden">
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

                {/* Volume */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                      {config.volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      输出音量（蓝牙音箱混音）
                    </span>
                    <span className="mono-num text-[var(--text-muted)]">{Math.round(config.volume * 100)}%</span>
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
                            speedTrainer: { ...config.speedTrainer, everyBars: Math.max(1, Number(e.target.value)) },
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
                            speedTrainer: { ...config.speedTrainer, stepBpm: Math.max(1, Number(e.target.value)) },
                          })
                        }
                        className="mono-num w-full rounded border bg-[var(--bg-inset)] px-2 py-1 text-[var(--text-primary)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[var(--text-muted)]">上限 BPM</span>
                      <input
                        type="number"
                        min={50}
                        max={240}
                        value={config.speedTrainer.maxBpm}
                        onChange={(e) =>
                          onChangeConfig({
                            ...config,
                            speedTrainer: { ...config.speedTrainer, maxBpm: Math.min(240, Number(e.target.value)) },
                          })
                        }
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
                            gapClick: { ...config.gapClick, playBars: Math.max(1, Number(e.target.value)) },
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
                            gapClick: { ...config.gapClick, muteBars: Math.max(1, Number(e.target.value)) },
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
          )}
        </div>

        {/* Theme Switch */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? '切换为暖纸浅色模式' : '切换为暗色录音室模式'}
          aria-label="切换明暗主题"
          className="btn-tactile flex h-8 w-8 items-center justify-center rounded-md border text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          title="Kimi API 与私教设置"
          aria-label="打开设置"
          className="btn-tactile flex h-8 w-8 items-center justify-center rounded-md border text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Settings className="h-4 w-4" />
        </button>

        {/* AI Tutor Drawer Toggle */}
        <button
          type="button"
          onClick={onToggleAi}
          className="btn-tactile flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: aiOpen ? 'var(--accent)' : 'var(--bg-elevated)',
            borderColor: aiOpen ? 'var(--accent)' : 'var(--border-strong)',
            color: aiOpen ? 'var(--accent-ink)' : 'var(--text-primary)',
          }}
        >
          <Bot className="h-3.5 w-3.5" />
          <span>AI 私教</span>
        </button>
      </div>
    </header>
  );
}

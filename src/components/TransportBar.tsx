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
  X,
} from 'lucide-react';
import type { BeatTickEvent } from '../lib/audioEngine';
import { clampBpm, getBeatsPerBar } from '../lib/defaults';
import type { DrumPattern, MetronomeConfig, Subdivision, ThemeMode, TimeSignature } from '../types';
import { TransportAdvancedPopover } from './TransportAdvancedPopover';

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
  onDismissTimer: () => void;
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
  onDismissTimer,
}: TransportBarProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [bpmDraft, setBpmDraft] = useState(String(config.bpm));
  const tapTimesRef = useRef<number[]>([]);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setBpmDraft(String(config.bpm));
  }, [config.bpm]);

  useEffect(() => {
    if (!advancedOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setAdvancedOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdvancedOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [advancedOpen]);

  const setBpm = (bpm: number) => {
    const clamped = clampBpm(bpm);
    onChangeConfig({ ...config, bpm: clamped });
    setBpmDraft(String(clamped));
  };

  const commitBpmDraft = () => {
    const parsed = Number(bpmDraft);
    if (!bpmDraft.trim() || !Number.isFinite(parsed)) {
      setBpmDraft(String(config.bpm));
      return;
    }
    setBpm(parsed);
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

  const beatsCount = getBeatsPerBar(config.timeSignature);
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
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex items-center gap-2 pr-0.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
            aria-hidden="true"
          >
            <Activity className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="hidden text-sm font-semibold tracking-tight 2xl:inline">
            ToBeGuitarHero
          </span>
        </div>

        <div className="h-5 w-px" style={{ backgroundColor: 'var(--border-subtle)' }} />

        {/* Play / Pause */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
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

        {/* BPM Cluster (local draft prevents premature clamping while typing multi-digit BPM) */}
        <div
          className="flex items-center rounded-md border"
          style={{
            backgroundColor: 'var(--bg-inset)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setBpm(config.bpm - 2)}
            aria-label="降低 BPM"
            className="btn-tactile flex h-8 w-7 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-baseline gap-1 px-1.5">
            <input
              type="text"
              inputMode="numeric"
              value={bpmDraft}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                setBpmDraft(raw);
              }}
              onBlur={commitBpmDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitBpmDraft();
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setBpmDraft(String(config.bpm));
                  (e.target as HTMLInputElement).blur();
                }
              }}
              aria-label="BPM 数值"
              className="mono-num w-11 bg-transparent text-center text-sm font-semibold text-[var(--text-primary)] focus:outline-none"
            />
            <span className="text-[11px] font-medium text-[var(--text-muted)]">BPM</span>
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setBpm(config.bpm + 2)}
            aria-label="提高 BPM"
            className="btn-tactile flex h-8 w-7 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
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

      {/* Right: Timer, Advanced Popover, Theme, Settings, AI Tutor */}
      <div className="flex items-center gap-2">
        {activeTimer && (
          <div
            className="hidden items-center overflow-hidden rounded-md border text-xs md:flex"
            style={{
              backgroundColor: activeTimer.running ? 'var(--ok-soft)' : 'var(--bg-elevated)',
              borderColor: activeTimer.running ? 'var(--ok-border)' : 'var(--border-subtle)',
              color: activeTimer.running ? 'var(--ok)' : 'var(--text-secondary)',
            }}
          >
            <button
              type="button"
              onClick={onToggleTimerPause}
              title={`当前练习：${activeTimer.drillTitle}（点击暂停/继续）`}
              className="btn-tactile flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer"
            >
              <Timer className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-20 truncate 2xl:max-w-32">{activeTimer.drillTitle}</span>
              <span className="mono-num font-semibold">{formatTimer(activeTimer.remainingSeconds)}</span>
            </button>
            <button
              type="button"
              onClick={onDismissTimer}
              title="关闭计时器"
              aria-label="关闭计时器"
              className="btn-tactile border-l px-1.5 py-1.5 opacity-75 hover:opacity-100 cursor-pointer"
              style={{ borderColor: activeTimer.running ? 'var(--ok-border)' : 'var(--border-subtle)' }}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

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
            <TransportAdvancedPopover config={config} onChangeConfig={onChangeConfig} />
          )}
        </div>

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

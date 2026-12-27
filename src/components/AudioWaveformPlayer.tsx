import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Repeat, RotateCcw, RotateCw } from 'lucide-react';
import type { ThemeMode } from '../types';

interface AudioWaveformPlayerProps {
  audioBuffer: AudioBuffer;
  audioUrl: string;
  selectionStart: number;
  selectionEnd: number;
  onChangeSelection: (start: number, end: number) => void;
  theme: ThemeMode;
}

const SPEED_OPTIONS = [0.5, 0.65, 0.75, 0.85, 1.0] as const;

export function formatTimeSec(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenth = Math.floor((rem - whole) * 10);
  return `${mins}:${String(whole).padStart(2, '0')}.${tenth}`;
}

function computeWaveformPeaks(buffer: AudioBuffer, bucketCount: number): Float32Array {
  const peaks = new Float32Array(bucketCount);
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = ch0.length;
  if (totalSamples === 0) return peaks;

  const samplesPerBucket = Math.max(1, Math.floor(totalSamples / bucketCount));
  // Stride inside large buckets so peak extraction stays < 5ms even on 5-min songs
  const stride = Math.max(1, Math.floor(samplesPerBucket / 64));

  for (let b = 0; b < bucketCount; b++) {
    const start = b * samplesPerBucket;
    const end = Math.min(totalSamples, start + samplesPerBucket);
    let maxAbs = 0;
    for (let i = start; i < end; i += stride) {
      const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      const abs = Math.abs(sample);
      if (abs > maxAbs) maxAbs = abs;
    }
    peaks[b] = maxAbs;
  }

  let globalMax = 0;
  for (let i = 0; i < peaks.length; i++) {
    if (peaks[i] > globalMax) globalMax = peaks[i];
  }
  if (globalMax > 0.001) {
    for (let i = 0; i < peaks.length; i++) {
      peaks[i] = peaks[i] / globalMax;
    }
  }
  return peaks;
}

export function AudioWaveformPlayer({
  audioBuffer,
  audioUrl,
  selectionStart,
  selectionEnd,
  onChangeSelection,
  theme,
}: AudioWaveformPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const dragOriginRef = useRef<{ sec: number; x: number } | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(selectionStart);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [canvasWidth, setCanvasWidth] = useState(640);

  const duration = audioBuffer.duration;
  const peaks = useMemo(() => computeWaveformPeaks(audioBuffer, 240), [audioBuffer]);

  // Reset playback state when audio file changes
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentTime(0);
  }, [audioUrl]);

  // Apply pitch-preserved speed whenever playbackRate or audio changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
    const pitchAudio = audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
      mozPreservesPitch?: boolean;
    };
    pitchAudio.preservesPitch = true;
    pitchAudio.webkitPreservesPitch = true;
    pitchAudio.mozPreservesPitch = true;
  }, [playbackRate, audioUrl]);

  // Track canvas container width cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setCanvasWidth(Math.round(w));
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  // Animation loop for smooth playhead + tight A-B loop enforcement
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        if (loopEnabled && selectionEnd > selectionStart + 0.05 && audio.currentTime >= selectionEnd) {
          audio.currentTime = selectionStart;
        }
        setCurrentTime(audio.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, loopEnabled, selectionStart, selectionEnd]);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(200, canvasWidth);
    const height = 96;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = theme === 'dark';
    const bgColor = isDark ? '#0d0e10' : '#f4efe6';
    const regionFill = isDark ? 'rgba(229, 138, 46, 0.14)' : 'rgba(204, 102, 24, 0.14)';
    const barMuted = isDark ? '#3a404c' : '#c8bfb0';
    const barActive = isDark ? '#e58a2e' : '#c76114';
    const handleColor = isDark ? '#f09a42' : '#b8530b';
    const playheadColor = isDark ? '#ece9e2' : '#1f1b16';

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    const safeDur = Math.max(0.01, duration);
    const xStart = (selectionStart / safeDur) * width;
    const xEnd = (selectionEnd / safeDur) * width;

    // Shaded A-B region
    ctx.fillStyle = regionFill;
    ctx.fillRect(xStart, 0, Math.max(2, xEnd - xStart), height);

    // Center baseline
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    // Waveform bars
    const barSlot = width / peaks.length;
    const barW = Math.max(1.2, barSlot * 0.68);
    const midY = height / 2;
    const maxBarHalf = height * 0.42;

    for (let i = 0; i < peaks.length; i++) {
      const x = i * barSlot;
      const inRegion = x >= xStart && x <= xEnd;
      const halfH = Math.max(2, peaks[i] * maxBarHalf);
      ctx.fillStyle = inRegion ? barActive : barMuted;
      ctx.fillRect(x, midY - halfH, barW, halfH * 2);
    }

    // A & B boundary markers
    ctx.fillStyle = handleColor;
    ctx.fillRect(Math.max(0, xStart - 1), 0, 2, height);
    ctx.fillRect(Math.min(width - 2, xEnd - 1), 0, 2, height);

    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('A', Math.min(width - 14, Math.max(3, xStart + 4)), 12);
    ctx.fillText('B', Math.max(3, Math.min(width - 14, xEnd - 11)), 12);

    // Playhead
    const playX = Math.max(0, Math.min(width, (currentTime / safeDur) * width));
    ctx.fillStyle = playheadColor;
    ctx.fillRect(playX - 0.75, 0, 1.5, height);
  }, [peaks, duration, selectionStart, selectionEnd, currentTime, theme, canvasWidth]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      if (loopEnabled && (audio.currentTime < selectionStart || audio.currentTime >= selectionEnd - 0.05)) {
        audio.currentTime = selectionStart;
      }
      void audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  };

  const seekBy = (deltaSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Math.max(0, Math.min(duration, audio.currentTime + deltaSec));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const clientXToSec = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * duration;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const sec = clientXToSec(e.clientX);
    dragOriginRef.current = { sec, x: e.clientX };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragOriginRef.current) return;
    if (Math.abs(e.clientX - dragOriginRef.current.x) < 4) return;
    const curSec = clientXToSec(e.clientX);
    const a = Math.min(dragOriginRef.current.sec, curSec);
    const b = Math.max(dragOriginRef.current.sec, curSec);
    if (b - a >= 0.25) {
      onChangeSelection(a, b);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!origin) return;

    // Short click seeks playhead without altering A-B region
    if (Math.abs(e.clientX - origin.x) < 4) {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = origin.sec;
      }
      setCurrentTime(origin.sec);
    }
  };

  return (
    <div className="space-y-2.5">
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="auto"
        onEnded={() => {
          if (loopEnabled && audioRef.current) {
            audioRef.current.currentTime = selectionStart;
            void audioRef.current.play();
          } else {
            setIsPlaying(false);
          }
        }}
      />

      {/* Interactive Waveform Canvas */}
      <div
        className="overflow-hidden rounded-lg border"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-inset)' }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="block h-24 w-full cursor-crosshair touch-none select-none"
          aria-label="音频波形，拖拽可框选 A-B 循环区间，单击定位播放位置"
        />
      </div>

      {/* Transport & Speed Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={togglePlay}
            className="btn-tactile flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? '暂停' : '试听选区'}</span>
          </button>

          <button
            type="button"
            onClick={() => seekBy(-2)}
            title="快退 2 秒"
            className="btn-tactile flex items-center gap-1 rounded-md border px-2 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <RotateCcw className="h-3 w-3" />
            <span>-2s</span>
          </button>

          <button
            type="button"
            onClick={() => seekBy(2)}
            title="快进 2 秒"
            className="btn-tactile flex items-center gap-1 rounded-md border px-2 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <RotateCw className="h-3 w-3" />
            <span>+2s</span>
          </button>

          <button
            type="button"
            onClick={() => setLoopEnabled((v) => !v)}
            className="btn-tactile flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium cursor-pointer"
            style={{
              backgroundColor: loopEnabled ? 'var(--accent-soft)' : 'var(--bg-elevated)',
              borderColor: loopEnabled ? 'var(--accent-border)' : 'var(--border-subtle)',
              color: loopEnabled ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <Repeat className="h-3 w-3" />
            <span>A-B 循环</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextStart = Math.min(currentTime, Math.max(0, selectionEnd - 0.5));
              onChangeSelection(nextStart, selectionEnd);
            }}
            className="btn-tactile rounded-md border px-2 py-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            定 A
          </button>
          <button
            type="button"
            onClick={() => {
              const nextEnd = Math.max(currentTime, Math.min(duration, selectionStart + 0.5));
              onChangeSelection(selectionStart, nextEnd);
            }}
            className="btn-tactile rounded-md border px-2 py-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            定 B
          </button>
        </div>

        {/* Pitch-preserved Speed Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono-num text-[11px] text-[var(--text-muted)]">
            {formatTimeSec(currentTime)} / {formatTimeSec(duration)}
          </span>
          <div
            className="flex rounded-md border p-0.5"
            style={{ backgroundColor: 'var(--bg-inset)', borderColor: 'var(--border-subtle)' }}
          >
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className="btn-tactile mono-num rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: playbackRate === rate ? 'var(--bg-elevated)' : 'transparent',
                  color: playbackRate === rate ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

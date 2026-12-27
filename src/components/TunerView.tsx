import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Repeat, Volume2 } from 'lucide-react';
import { audioEngine } from '../lib/audioEngine';
import {
  midiToFrequency,
  midiToNoteLabel,
  TUNING_PRESETS,
  type DetectedPitch,
} from '../lib/musicTheory';

export function TunerView() {
  const [tuningId, setTuningId] = useState('standard');
  const [loopStringIdx, setLoopStringIdx] = useState<number | null>(null);
  const [activeStringIdx, setActiveStringIdx] = useState<number | null>(null);
  const loopTimerRef = useRef<number | null>(null);

  // Mic chromatic tuner
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [pitch, setPitch] = useState<DetectedPitch | null>(null);

  const tuning = TUNING_PRESETS.find((t) => t.id === tuningId) ?? TUNING_PRESETS[0];

  const stopLoop = () => {
    if (loopTimerRef.current !== null) {
      window.clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    setLoopStringIdx(null);
  };

  useEffect(() => {
    return () => {
      stopLoop();
      audioEngine.stopMicTuner();
    };
  }, []);

  useEffect(() => {
    stopLoop();
  }, [tuningId]);

  const playStringReference = (idx: number) => {
    const midi = tuning.midiNotes[idx];
    const freq = midiToFrequency(midi);
    audioEngine.playGuitarTone(freq, 2.2);
    setActiveStringIdx(idx);
    window.setTimeout(() => setActiveStringIdx((c) => (c === idx ? null : c)), 900);
  };

  const toggleLoopString = (idx: number) => {
    if (loopStringIdx === idx) {
      stopLoop();
      return;
    }
    stopLoop();
    setLoopStringIdx(idx);
    playStringReference(idx);
    loopTimerRef.current = window.setInterval(() => {
      playStringReference(idx);
    }, 2100);
  };

  const handleToggleMic = async () => {
    if (micActive) {
      audioEngine.stopMicTuner();
      setMicActive(false);
      setPitch(null);
      return;
    }
    setMicError(null);
    try {
      await audioEngine.startMicTuner((detected) => {
        setPitch(detected);
      });
      setMicActive(true);
    } catch (err) {
      setMicError(
        `无法启动麦克风：${err instanceof Error ? err.message : '请检查浏览器麦克风权限，或直接使用左侧标准参考音模式。'}`,
      );
    }
  };

  const clampedCents = pitch ? Math.max(-50, Math.min(50, pitch.cents)) : 0;
  const inTune = pitch !== null && Math.abs(pitch.cents) <= 5;
  const needlePct = 50 + clampedCents;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-5 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">电吉他调音工具</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            支持通过蓝牙音箱播放 6 根弦参考基准音（免麦克风），也支持开启电脑麦克风实时校音。
          </p>
        </div>

        <select
          aria-label="选择调音预设"
          value={tuningId}
          onChange={(e) => setTuningId(e.target.value)}
          className="self-end rounded-md border px-2.5 py-1.5 text-xs font-medium leading-tight text-[var(--text-primary)] cursor-pointer"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
        >
          {TUNING_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name} — {preset.shortLabel}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Reference Tone Player (Bluetooth Amp Friendly) */}
        <section
          className="rounded-xl border p-5 lg:col-span-7"
          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">标准参考音播放（走蓝牙音箱）</h2>
            {loopStringIdx !== null && (
              <button
                type="button"
                onClick={stopLoop}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                停止循环发声
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {tuning.midiNotes.map((midi, idx) => {
              const stringNumber = 6 - idx;
              const freq = midiToFrequency(midi);
              const noteLabel = midiToNoteLabel(midi);
              const isPlayingNow = activeStringIdx === idx || loopStringIdx === idx;
              const isLooping = loopStringIdx === idx;

              return (
                <div
                  key={`${tuningId}-${idx}`}
                  className="flex flex-col justify-between rounded-lg border p-3"
                  style={{
                    backgroundColor: isPlayingNow ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: isPlayingNow ? 'var(--accent-border)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>第 {stringNumber} 弦</span>
                    <span className="mono-num">{freq.toFixed(1)} Hz</span>
                  </div>

                  <div className="mono-num my-2 text-2xl font-semibold text-[var(--text-primary)]">
                    {noteLabel}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => playStringReference(idx)}
                      className="btn-tactile flex flex-1 items-center justify-center gap-1 rounded border py-1.5 text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Volume2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>试听</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLoopString(idx)}
                      title="循环发声，腾出双手拧弦钮"
                      aria-label={`循环播放第 ${stringNumber} 弦`}
                      className="btn-tactile flex h-7 w-8 items-center justify-center rounded border cursor-pointer"
                      style={{
                        backgroundColor: isLooping ? 'var(--accent)' : 'var(--bg-panel)',
                        borderColor: isLooping ? 'var(--accent)' : 'var(--border-subtle)',
                        color: isLooping ? 'var(--accent-ink)' : 'var(--text-secondary)',
                      }}
                    >
                      <Repeat className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Microphone Chromatic Tuner */}
        <section
          className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-5"
          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">麦克风实时调音表</h2>
              <button
                type="button"
                onClick={() => void handleToggleMic()}
                className="btn-tactile flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: micActive ? 'var(--danger-soft)' : 'var(--accent)',
                  borderColor: micActive ? 'var(--danger-border)' : 'var(--accent)',
                  color: micActive ? 'var(--danger)' : 'var(--accent-ink)',
                }}
              >
                {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                <span>{micActive ? '关闭麦克风' : '开启听音'}</span>
              </button>
            </div>

            {micError && (
              <div
                className="mb-4 rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--danger)',
                }}
              >
                {micError}
              </div>
            )}

            {/* Pitch Display */}
            <div
              className="flex flex-col items-center justify-center rounded-lg border px-4 py-7 text-center"
              style={{
                backgroundColor: 'var(--bg-inset)',
                borderColor: inTune ? 'var(--ok-border)' : 'var(--border-subtle)',
              }}
            >
              <div
                className="mono-num text-5xl font-semibold tracking-tight"
                style={{ color: inTune ? 'var(--ok)' : 'var(--text-primary)' }}
              >
                {pitch ? `${pitch.noteName}${pitch.octave}` : '--'}
              </div>
              <div className="mono-num mt-1.5 text-xs text-[var(--text-secondary)]">
                {pitch
                  ? `${pitch.frequency.toFixed(1)} Hz · ${pitch.cents > 0 ? `+${pitch.cents}` : pitch.cents} cents`
                  : micActive
                    ? '请拨响一根空弦（清音音色识别最稳）'
                    : '点击右上角开启听音'}
              </div>

              {/* Cents Meter Bar */}
              <div className="mt-6 w-full max-w-xs">
                <div className="mono-num mb-1.5 flex justify-between text-[11px] text-[var(--text-muted)]">
                  <span>偏低 -50¢</span>
                  <span style={{ color: inTune ? 'var(--ok)' : 'var(--text-secondary)' }}>
                    {inTune ? '音准命中' : '0¢'}
                  </span>
                  <span>偏高 +50¢</span>
                </div>
                <div
                  className="relative h-3 w-full overflow-hidden rounded-full border"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
                >
                  {/* Center target zone */}
                  <div
                    className="absolute bottom-0 top-0 left-[45%] w-[10%]"
                    style={{ backgroundColor: 'var(--ok-soft)' }}
                  />
                  {/* Center tick */}
                  <div
                    className="absolute bottom-0 top-0 left-1/2 w-px -translate-x-1/2"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                  {/* Needle */}
                  {pitch && (
                    <div
                      className="absolute top-0.5 bottom-0.5 w-2 -translate-x-1/2 rounded-full"
                      style={{
                        left: `${needlePct}%`,
                        backgroundColor: inTune ? 'var(--ok)' : 'var(--accent)',
                        transition: 'left 80ms linear',
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[var(--text-muted)]">
            小贴士：给吃灰许久的电吉他调弦时，建议音箱切到<strong>清音通道（Clean）</strong>、拨弦后让音延展 1–2 秒，从低到高拧紧弦钮更容易保持音准稳定。
          </p>
        </section>
      </div>
    </div>
  );
}

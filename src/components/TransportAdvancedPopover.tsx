import { useEffect, useState } from 'react';
import { Bluetooth, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import {
  audioEngine,
  type AudioOutputDeviceInfo,
  type AudioOutputDiagnostics,
} from '../lib/audioEngine';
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
  const [devices, setDevices] = useState<AudioOutputDeviceInfo[]>([]);
  const [labelsHidden, setLabelsHidden] = useState(false);
  const [diagnostics, setDiagnostics] = useState<AudioOutputDiagnostics>(() =>
    audioEngine.getOutputDiagnostics(),
  );
  const [checkingDevices, setCheckingDevices] = useState(false);
  const [outputStatus, setOutputStatus] = useState<string | null>(null);

  useEffect(() => {
    setMaxBpmDraft(String(config.speedTrainer.maxBpm));
  }, [config.speedTrainer.maxBpm]);

  const scanOutputs = async () => {
    setCheckingDevices(true);
    try {
      const res = await audioEngine.listAudioOutputDevices();
      setDevices(res.devices);
      setLabelsHidden(res.labelsHidden);
      setDiagnostics(audioEngine.getOutputDiagnostics());
      const bt = res.devices.find((d) => d.isBluetoothLikely);
      if (bt) {
        setOutputStatus(`已识别到疑似蓝牙/音箱设备：${bt.label}`);
      } else if (res.labelsHidden) {
        setOutputStatus('浏览器已按 Windows 默认音频输出播放（设备名称受浏览器隐私策略隐藏，点右上角「试音」可验证蓝牙音箱出声）');
      } else if (res.devices.length > 0) {
        setOutputStatus(`共检测到 ${res.devices.length} 个音频输出设备`);
      } else {
        setOutputStatus('将自动跟随 Windows 系统当前默认音频输出');
      }
    } finally {
      setCheckingDevices(false);
    }
  };

  useEffect(() => {
    void scanOutputs();
  }, []);

  const commitMaxBpm = () => {
    const nextMax = parseClampedInt(maxBpmDraft, 50, 240, config.speedTrainer.maxBpm);
    onChangeConfig({
      ...config,
      speedTrainer: { ...config.speedTrainer, maxBpm: nextMax },
    });
    setMaxBpmDraft(String(nextMax));
  };

  const handleSelectOutput = async (deviceId: string) => {
    const ok = await audioEngine.setAudioOutputDevice(deviceId);
    onChangeConfig({ ...config, outputDeviceId: deviceId });
    setDiagnostics(audioEngine.getOutputDiagnostics());
    setOutputStatus(ok ? '已切换浏览器音频输出设备' : '当前浏览器不支持单独指定输出，将跟随系统默认设备');
  };

  return (
    <div
      className="fixed right-4 top-16 z-50 max-h-[82vh] w-80 overflow-y-auto rounded-xl border p-4"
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

        {/* Bluetooth Speaker & Visual Latency Sync */}
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Bluetooth className="h-3.5 w-3.5 text-[var(--accent)]" />
              蓝牙音箱输出与声画校准
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => audioEngine.playAudioCheckBeep()}
                className="btn-tactile rounded border px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] cursor-pointer"
                style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}
              >
                试音
              </button>
              <button
                type="button"
                onClick={() => void scanOutputs()}
                title="重新检测音频输出设备"
                aria-label="重新检测音频输出设备"
                className="btn-tactile rounded border p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
              >
                <RefreshCw className={`h-3 w-3 ${checkingDevices ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {diagnostics.sinkIdSupported && devices.length > 0 && !labelsHidden && (
            <select
              aria-label="选择音频输出设备"
              value={config.outputDeviceId}
              onChange={(e) => void handleSelectOutput(e.target.value)}
              className="w-full rounded border bg-[var(--bg-inset)] px-2 py-1.5 text-xs text-[var(--text-primary)] cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <option value="">跟随系统默认输出</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.isBluetoothLikely ? `[蓝牙/音箱] ${d.label}` : d.label}
                </option>
              ))}
            </select>
          )}

          {outputStatus && (
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {outputStatus}
              {diagnostics.outputLatencyMs !== null && ` · 系统报告延迟约 ${diagnostics.outputLatencyMs}ms`}
            </p>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">拍点 LED 蓝牙延迟补偿</span>
              <span className="mono-num text-[var(--text-primary)]">{config.visualLatencyMs} ms</span>
            </div>
            <input
              type="range"
              min={0}
              max={350}
              step={10}
              value={config.visualLatencyMs}
              onChange={(e) => onChangeConfig({ ...config, visualLatencyMs: Number(e.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
            <div className="flex items-center gap-1.5">
              {[
                { label: '有线 0ms', val: 0 },
                { label: '蓝牙 150ms', val: 150 },
                { label: '蓝牙 220ms', val: 220 },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => onChangeConfig({ ...config, visualLatencyMs: preset.val })}
                  className="btn-tactile mono-num flex-1 rounded border py-0.5 text-[11px] cursor-pointer"
                  style={{
                    backgroundColor:
                      config.visualLatencyMs === preset.val ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    borderColor:
                      config.visualLatencyMs === preset.val ? 'var(--accent-border)' : 'var(--border-subtle)',
                    color:
                      config.visualLatencyMs === preset.val ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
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

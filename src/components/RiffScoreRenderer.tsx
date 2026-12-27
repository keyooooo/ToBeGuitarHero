import { useEffect, useRef, useState } from 'react';
import * as alphaTab from '@coderline/alphatab';
import { TUNING_PRESETS } from '../lib/musicTheory';
import type { ScoreViewMode, ThemeMode } from '../types';

interface RiffScoreRendererProps {
  alphaTex: string;
  tuningId: string;
  bpm: number;
  viewMode: ScoreViewMode;
  theme: ThemeMode;
  gpBuffer?: ArrayBuffer | null;
}

function toStaveProfile(mode: ScoreViewMode): alphaTab.StaveProfile {
  if (mode === 'tab') return alphaTab.StaveProfile.Tab;
  if (mode === 'score') return alphaTab.StaveProfile.Score;
  return alphaTab.StaveProfile.ScoreTab;
}

function buildAlphaTexSource(alphaTex: string, tuningId: string, bpm: number): string {
  const trimmed = alphaTex.trim();
  // If the user already wrote a full alphaTex document with '.' metadata separator, keep it as-is
  if (/(^|\n)\s*\.\s*(\n|$)/.test(trimmed)) {
    return trimmed;
  }
  const tuning = TUNING_PRESETS.find((t) => t.id === tuningId) ?? TUNING_PRESETS[0];
  return `\\tempo ${bpm}\n\\tuning ${tuning.alphaTexTuning}\n.\n${trimmed}`;
}

export default function RiffScoreRenderer({
  alphaTex,
  tuningId,
  bpm,
  viewMode,
  theme,
  gpBuffer,
}: RiffScoreRendererProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    setRenderError(null);
    el.innerHTML = '';

    const isDark = theme === 'dark';
    const settings = new alphaTab.Settings();
    settings.core.useWorkers = false;
    settings.core.fontDirectory = '/alphatab/font/';
    settings.core.engine = 'svg';
    settings.display.staveProfile = toStaveProfile(viewMode);
    settings.display.layoutMode = alphaTab.LayoutMode.Page;
    settings.display.scale = 1.05;
    settings.player.enablePlayer = false;

    const ink = isDark ? '#ece9e2' : '#1b1a17';
    const muted = isDark ? '#a8a49b' : '#534f46';
    const line = isDark ? '#4a505d' : '#a8a092';
    const bar = isDark ? '#697182' : '#706a5f';

    settings.display.resources.mainGlyphColor = alphaTab.model.Color.fromJson(ink)!;
    settings.display.resources.secondaryGlyphColor = alphaTab.model.Color.fromJson(muted)!;
    settings.display.resources.staffLineColor = alphaTab.model.Color.fromJson(line)!;
    settings.display.resources.barSeparatorColor = alphaTab.model.Color.fromJson(bar)!;
    settings.display.resources.barNumberColor = alphaTab.model.Color.fromJson(muted)!;
    settings.display.resources.scoreInfoColor = alphaTab.model.Color.fromJson(ink)!;

    let api: alphaTab.AlphaTabApi | null = null;
    try {
      api = new alphaTab.AlphaTabApi(el, settings);
      api.error.on((err) => {
        setRenderError(`谱面语法解析失败：${err.message || '请检查 alphaTex 语法（例如 5.6.8 表示 6弦5品八分音符）'}`);
      });

      if (gpBuffer) {
        api.load(new Uint8Array(gpBuffer.slice(0)));
      } else {
        const source = buildAlphaTexSource(alphaTex, tuningId, bpm);
        api.tex(source);
      }
    } catch (err) {
      setRenderError(`谱面渲染失败：${err instanceof Error ? err.message : '未知错误'}`);
    }

    return () => {
      if (api) {
        try {
          api.destroy();
        } catch {
          // ignore cleanup errors on unmount
        }
      }
    };
  }, [alphaTex, tuningId, bpm, viewMode, theme, gpBuffer]);

  return (
    <div className="space-y-2">
      {renderError && (
        <div
          className="rounded-lg border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--danger)',
          }}
        >
          {renderError}
        </div>
      )}
      <div
        className="overflow-x-auto rounded-lg border p-3"
        style={{
          backgroundColor: 'var(--bg-inset)',
          borderColor: 'var(--border-subtle)',
          minHeight: '140px',
        }}
      >
        <div ref={hostRef} className="min-w-[520px]" />
      </div>
    </div>
  );
}

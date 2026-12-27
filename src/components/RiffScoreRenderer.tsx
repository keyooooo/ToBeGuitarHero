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

export function buildAlphaTexSource(alphaTex: string, tuningId: string, bpm: number): string {
  const trimmed = alphaTex.trim();
  // Detect alphaTex metadata separator `.` either on its own line or inline (`\tempo 120 . 5.6.8`)
  if (/(^|\s)\.(?=\s|$)/.test(trimmed)) {
    return trimmed;
  }
  const tuning = TUNING_PRESETS.find((t) => t.id === tuningId) ?? TUNING_PRESETS[0];
  return `\\tempo ${bpm}\n\\tuning ${tuning.alphaTexTuning}\n.\n${trimmed}`;
}

export function buildSmuflFontSources(baseUrl: string): Map<alphaTab.FontFileFormat, string> {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new Map([
    [alphaTab.FontFileFormat.Woff2, `${normalizedBase}alphatab/font/Bravura.woff2`],
  ]);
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
    const baseUrl = import.meta.env.BASE_URL.endsWith('/')
      ? import.meta.env.BASE_URL
      : `${import.meta.env.BASE_URL}/`;
    const fontBase = `${baseUrl}alphatab/font/`;

    const settings = new alphaTab.Settings();
    settings.core.useWorkers = false;
    settings.core.fontDirectory = fontBase;
    settings.core.smuflFontSources = buildSmuflFontSources(import.meta.env.BASE_URL);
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
        if (gpBuffer) {
          setRenderError(`无法解析该 Guitar Pro 文件：${err.message || '文件可能损坏或版本不受支持'}`);
        } else {
          setRenderError(`谱面语法解析失败：${err.message || '请检查 alphaTex 语法（例如 5.6.8 表示 6弦5品八分音符）'}`);
        }
      });

      if (gpBuffer) {
        const loaded = api.load(new Uint8Array(gpBuffer.slice(0)));
        if (!loaded) {
          setRenderError('无法加载该 Guitar Pro 文件，请确认文件为有效的 .gp / .gp5 / .gpx 吉他谱。');
        }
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

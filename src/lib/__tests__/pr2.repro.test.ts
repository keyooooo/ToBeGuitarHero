import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computeWindowIndexForDate } from '../../components/PracticeHeatmap';
import { buildAlphaTexSource, buildSmuflFontSources } from '../../components/RiffScoreRenderer';
import { parseAiProposals } from '../aiActions';
import { isValidDateKey } from '../defaults';
import { TUNING_PRESETS } from '../musicTheory';
import { loadRiffs, parseAndValidateBackupJson, saveRiffs } from '../storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('PR #2 Code Review Bug Reproductions', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('rejects impossible calendar dates like 2026-99-99 in backup journals and journeyStartDate', () => {
    const raw = JSON.stringify({
      version: 2,
      journeyStartDate: '2026-99-99',
      journals: {
        '2026-99-99': { date: '2026-99-99', totalMinutes: 10, completions: [], markdown: 'bad', tabLinks: [] },
        '2026-02-30': { date: '2026-02-30', totalMinutes: 10, completions: [], markdown: 'bad feb', tabLinks: [] },
        '2026-12-27': { date: '2026-12-27', totalMinutes: 15, completions: [], markdown: 'ok', tabLinks: [] },
      },
    });
    const res = parseAndValidateBackupJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.journeyStartDate).toBeUndefined();
    expect(Object.keys(res.data.journals ?? {})).toEqual(['2026-12-27']);
  });

  it('deduplicates duplicate drill and riff IDs in imported JSON backups', () => {
    const raw = JSON.stringify({
      version: 2,
      drills: [
        { id: 'dup-1', title: 'Drill A', category: 'technique', targetMinutes: 5, currentBpm: 70, targetBpm: 90 },
        { id: 'dup-1', title: 'Drill B', category: 'rhythm', targetMinutes: 5, currentBpm: 80, targetBpm: 100 },
      ],
      riffs: [
        { id: 'r-dup', title: 'Riff A', style: 'Rock', tuningId: 'standard', bpm: 90, alphaTex: '5.6.8 |' },
        { id: 'r-dup', title: 'Riff B', style: 'Emo', tuningId: 'facgce', bpm: 110, alphaTex: '0.6.8 |' },
      ],
    });
    const res = parseAndValidateBackupJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const drillIds = (res.data.drills ?? []).map((d) => d.id);
    const riffIds = (res.data.riffs ?? []).map((r) => r.id);
    expect(new Set(drillIds).size).toBe(2);
    expect(new Set(riffIds).size).toBe(2);
  });

  it('parses CRLF fenced guitar-drill blocks from Windows-style line endings', () => {
    const crlfReply =
      '试着练这个段子：\r\n```guitar-drill\r\n{"title":"CRLF 练习","category":"rhythm","targetMinutes":8,"currentBpm":82,"targetBpm":105}\r\n```\r\n';
    const parsed = parseAiProposals(crlfReply);
    expect(parsed.drills).toHaveLength(1);
    expect(parsed.drills[0].title).toBe('CRLF 练习');
  });

  it('does not claim DAEAC#E is a minor-3rd transposition of FACGCE', () => {
    const daeace = TUNING_PRESETS.find((t) => t.id === 'daeac#e');
    expect(daeace?.emoTip).toBeDefined();
    expect(daeace?.emoTip).not.toContain('低小三度');
  });

  it('preserves an explicitly emptied riffs list instead of resurrecting defaults', () => {
    saveRiffs([]);
    expect(loadRiffs()).toEqual([]);
  });

  it('validates leap years and computes UTC heatmap windows without DST off-by-one', () => {
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2028-02-29')).toBe(true);
    expect(computeWindowIndexForDate('2026-03-01', '2026-03-31')).toBe(1);
    expect(computeWindowIndexForDate('2026-03-01', '2026-03-30')).toBe(0);
  });

  it('does not double-prepend alphaTex header when inline dot separator is already present', () => {
    const inline = '\\tempo 120 . 5.6.8 8.6.8 |';
    expect(buildAlphaTexSource(inline, 'standard', 90)).toBe(inline);
    const plain = '5.6.8 8.6.8 |';
    expect(buildAlphaTexSource(plain, 'facgce', 110)).toContain('\\tuning E4 C4 G3 C3 A2 F2');
  });

  it('handles array payloads, fallback fields, and unclosed streaming fences safely in parseAiProposals', () => {
    const reply = [
      '建议这两项：',
      '```guitar-drill',
      '[{"title":"A","category":"invalid","currentBpm":999},{"title":"B","targetMinutes":15}]',
      '```',
      '正在输出下一段：',
      '```guitar-riff',
      '{"title":"未闭合',
    ].join('\n');
    const parsed = parseAiProposals(reply);
    expect(parsed.drills).toHaveLength(2);
    expect(parsed.drills[0].category).toBe('technique');
    expect(parsed.drills[0].currentBpm).toBe(240);
    expect(parsed.riffs).toHaveLength(0);
    expect(parsed.cleanMarkdown).toContain('{"title":"未闭合');
  });

  it('builds raw SMuFL font paths (without css url() wrapper) for root and subpath bases', () => {
    const rootSources = buildSmuflFontSources('/');
    const subSources = buildSmuflFontSources('/ToBeGuitarHero');
    const rootVal = Array.from(rootSources.values())[0];
    const subVal = Array.from(subSources.values())[0];
    expect(rootVal).toBe('/alphatab/font/Bravura.woff2');
    expect(subVal).toBe('/ToBeGuitarHero/alphatab/font/Bravura.woff2');
    expect(rootVal.startsWith('url(')).toBe(false);
  });
});

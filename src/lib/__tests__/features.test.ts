import { describe, expect, it } from 'vitest';
import { buildMonthlyHeatmapWindow } from '../../components/PracticeHeatmap';
import { parseAiProposals } from '../aiActions';
import { midiToNoteLabel, SCALE_DEFINITIONS, TUNING_PRESETS } from '../musicTheory';
import { parseAndValidateBackupJson } from '../storage';

describe('New Features: Heatmap, AI Proposals, Riff Vault, Midwest Emo Theory', () => {
  it('builds a 30-day heatmap window starting directly from journeyStartDate', () => {
    const res = buildMonthlyHeatmapWindow({
      startDateKey: '2026-12-27',
      todayKey: '2026-12-27',
      windowIndex: 0,
      journals: {
        '2026-12-27': {
          date: '2026-12-27',
          totalMinutes: 25,
          completions: [],
          markdown: '',
          tabLinks: [],
          updatedAt: '2026-12-27T10:00:00Z',
        },
      },
    });

    expect(res.days).toHaveLength(30);
    expect(res.days[0].date).toBe('2026-12-27');
    expect(res.days[0].isToday).toBe(true);
    expect(res.days[0].isFuture).toBe(false);
    expect(res.days[0].minutes).toBe(25);
    expect(res.days[1].date).toBe('2026-12-28');
    expect(res.days[1].isFuture).toBe(true);
    expect(res.days[29].date).toBe('2027-01-25');
  });

  it('parses valid guitar-drill and guitar-riff blocks while keeping malformed blocks safe', () => {
    const reply = [
      '这个 Midwest Emo 分解非常值得练，建议先慢练。',
      '',
      '```guitar-drill',
      '{"title":"FACGCE 空弦分解慢练","category":"rhythm","targetMinutes":10,"currentBpm":80,"targetBpm":112,"notes":"注意高音空弦延音"}',
      '```',
      '',
      '```guitar-riff',
      '{"title":"Fmaj9 经典分解","style":"Midwest Emo","tuningId":"facgce","bpm":112,"alphaTex":"0.6.8 3.5.8 0.4.8 0.3.8 |","notes":"清音通道"}',
      '```',
      '',
      '```guitar-drill',
      '{broken json here',
      '```',
    ].join('\n');

    const parsed = parseAiProposals(reply);
    expect(parsed.drills).toHaveLength(1);
    expect(parsed.drills[0].title).toBe('FACGCE 空弦分解慢练');
    expect(parsed.drills[0].currentBpm).toBe(80);
    expect(parsed.riffs).toHaveLength(1);
    expect(parsed.riffs[0].tuningId).toBe('facgce');
    expect(parsed.cleanMarkdown).toContain('这个 Midwest Emo 分解非常值得练');
    // Malformed fence stays untouched in markdown instead of crashing
    expect(parsed.cleanMarkdown).toContain('{broken json here');
  });

  it('validates and restores riffs and journeyStartDate from JSON backup', () => {
    const json = JSON.stringify({
      version: 2,
      journeyStartDate: '2026-12-27',
      riffs: [
        {
          id: 'r1',
          title: 'Twinkle Lick',
          style: 'Midwest Emo',
          tuningId: 'facgce',
          bpm: 118,
          alphaTex: '0.6.8 3.5.8 |',
        },
        { id: 'r2', title: 'Missing alphaTex' },
      ],
    });
    const res = parseAndValidateBackupJson(json);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.journeyStartDate).toBe('2026-12-27');
    expect(res.data.riffs).toHaveLength(1);
    expect(res.data.riffs?.[0].tuningId).toBe('facgce');
  });

  it('defines accurate MIDI pitches for Midwest Emo FACGCE and DAEAC#E tunings and Lydian/Maj9 theory', () => {
    const facgce = TUNING_PRESETS.find((t) => t.id === 'facgce');
    expect(facgce?.midiNotes.map(midiToNoteLabel)).toEqual(['F2', 'A2', 'C3', 'G3', 'C4', 'E4']);

    const daeace = TUNING_PRESETS.find((t) => t.id === 'daeac#e');
    expect(daeace?.midiNotes.map(midiToNoteLabel)).toEqual(['D2', 'A2', 'E3', 'A3', 'C#4', 'E4']);

    const lydian = SCALE_DEFINITIONS.find((s) => s.id === 'lydian');
    expect(lydian?.intervals).toEqual([0, 2, 4, 6, 7, 9, 11]);
    const maj9 = SCALE_DEFINITIONS.find((s) => s.id === 'maj9');
    expect(maj9?.intervals).toEqual([0, 2, 4, 7, 11]);
  });
});

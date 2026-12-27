import { beforeEach, describe, expect, it, vi } from 'vitest';
import { audioEngine } from '../audioEngine';
import { clampBpm, DEFAULT_METRONOME, parseClampedInt, sanitizeHttpUrl } from '../defaults';
import { GuitarPitchDetector } from '../pitchDetector';
import {
  DEFAULT_DRILLS,
  loadDrills,
  parseAndValidateBackupJson,
  saveDrills,
  saveTheme,
  subscribeStorageErrors,
} from '../storage';

function createMemoryStorage(throwOnSet = false): Storage {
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
      if (throwOnSet) throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      store.set(key, value);
    },
  };
}

describe('MVP Bug Regression Suite', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('loads starter drills on first launch but preserves an explicitly emptied list', () => {
    expect(loadDrills().length).toBe(DEFAULT_DRILLS.length);
    saveDrills([]);
    expect(loadDrills()).toEqual([]);
  });

  it('catches localStorage QuotaExceededError cleanly and notifies subscribers', () => {
    vi.stubGlobal('localStorage', createMemoryStorage(true));
    const errors: string[] = [];
    const unsub = subscribeStorageErrors((msg) => errors.push(msg));
    try {
      expect(saveTheme('light')).toBe(false);
      expect(saveDrills([])).toBe(false);
      expect(errors.length).toBe(2);
    } finally {
      unsub();
    }
  });

  it('sanitizes tab URLs and rejects javascript:, data:, and file: schemes', () => {
    expect(sanitizeHttpUrl('https://www.songsterr.com/a/wsa/test')).toBe(
      'https://www.songsterr.com/a/wsa/test',
    );
    expect(sanitizeHttpUrl('http://localhost:5173/tab')).toBe('http://localhost:5173/tab');
    expect(sanitizeHttpUrl('javascript:alert(localStorage.getItem("tbgh:ai-settings"))')).toBeNull();
    expect(sanitizeHttpUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHttpUrl('file:///etc/passwd')).toBeNull();
  });

  it('validates JSON backups strictly, strips XSS links, blocks prototype keys, and restores metronome', () => {
    expect(parseAndValidateBackupJson('{not json').ok).toBe(false);
    expect(parseAndValidateBackupJson(JSON.stringify({ journals: [] })).ok).toBe(false);
    expect(parseAndValidateBackupJson(JSON.stringify({ drills: 'bad' })).ok).toBe(false);

    const payload = JSON.stringify({
      version: 1,
      drills: [
        { id: 'd1', title: '扫拨基础', category: 'technique', targetMinutes: 10, currentBpm: 92, targetBpm: 120 },
        { id: 'bad-empty-title' },
      ],
      journals: {
        '2026-12-27': {
          date: '2026-12-27',
          totalMinutes: 15,
          completions: [{ drillId: 'd1', title: '扫拨基础', bpm: 92, minutes: 10 }],
          markdown: '手感不错',
          tabLinks: ['https://www.songsterr.com/', 'javascript:alert(1)'],
        },
        '__proto__': { markdown: 'polluted' },
        'not-a-date': { markdown: 'ignored' },
      },
      metronome: { bpm: 132, pattern: 'funk', volume: 0.6 },
    });

    const parsed = parseAndValidateBackupJson(payload);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.drills).toHaveLength(1);
    expect(parsed.data.drills?.[0].currentBpm).toBe(92);
    expect(Object.keys(parsed.data.journals ?? {})).toEqual(['2026-12-27']);
    expect(parsed.data.journals?.['2026-12-27'].tabLinks).toEqual(['https://www.songsterr.com/']);
    expect(parsed.data.metronome?.bpm).toBe(132);
    expect(parsed.data.metronome?.pattern).toBe('funk');
  });

  it('clamps BPM and integer config values without NaN pollution', () => {
    expect(clampBpm(Number.NaN)).toBe(DEFAULT_METRONOME.bpm);
    expect(clampBpm(10)).toBe(40);
    expect(clampBpm(999)).toBe(240);
    expect(parseClampedInt('', 1, 32, 4)).toBe(4);
    expect(parseClampedInt('abc', 1, 32, 4)).toBe(4);
    expect(parseClampedInt('12', 1, 32, 4)).toBe(12);
  });

  it('uses fixed 8th-note subdivision (2) for rock drum groove even when hidden subdivision is 4', () => {
    audioEngine.updateConfig({
      ...DEFAULT_METRONOME,
      pattern: 'rock',
      subdivision: 4,
    });
    expect(audioEngine.getEffectiveSubdivision()).toBe(2);
  });

  it('detects synthetic guitar string frequencies accurately and rejects silence', () => {
    const detector = new GuitarPitchDetector();
    const sampleRate = 44100;
    const size = 4096;

    const silence = new Float32Array(size);
    expect(detector.detect(silence, sampleRate).frequency).toBeNull();

    // Verify all 6 open electric guitar strings (E2..E4) plus 12th fret E5 without octave jumps
    const targets = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63, 659.25];
    for (const freq of targets) {
      const wave = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        wave[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
      }
      const res = detector.detect(wave, sampleRate);
      expect(res.frequency).not.toBeNull();
      expect(Math.abs((res.frequency ?? 0) - freq)).toBeLessThan(freq * 0.01);
    }
  });
});

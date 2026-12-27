import { describe, expect, it } from 'vitest';
import { buildBasicPitchModelUrl } from '../audioTranscriber';
import { mapDetectedNotesToAlphaTex, type DetectedNote } from '../tabMapper';

describe('tabMapper (MIDI to playable guitar alphaTex)', () => {
  it('maps A minor pentatonic cleanly in open/low position on E standard', () => {
    // At 120 BPM, 1 eighth note = 0.25s
    const notes: DetectedNote[] = [
      { startTime: 0.0, duration: 0.24, pitchMidi: 45, amplitude: 0.8 }, // A2 -> 0.5 or 5.6
      { startTime: 0.25, duration: 0.24, pitchMidi: 48, amplitude: 0.8 }, // C3 -> 3.5
      { startTime: 0.5, duration: 0.24, pitchMidi: 50, amplitude: 0.8 }, // D3 -> 0.4
      { startTime: 0.75, duration: 0.24, pitchMidi: 52, amplitude: 0.8 }, // E3 -> 2.4
    ];

    const res = mapDetectedNotesToAlphaTex(notes, {
      tuningId: 'standard',
      bpm: 120,
      timeSignature: '4/4',
      quantize: 8,
      position: 'open',
    });

    expect(res.noteCount).toBe(4);
    expect(res.measureCount).toBe(1);
    expect(res.alphaTex).toContain('0.5.8'); // Open A string favored in open position
    expect(res.alphaTex).toContain('0.4.8'); // Open D string favored in open position
    expect(res.alphaTex).toContain('|');
  });

  it('prefers higher frets when positionPreference is high', () => {
    const notes: DetectedNote[] = [
      { startTime: 0.0, duration: 0.5, pitchMidi: 64, amplitude: 0.9 }, // E4: 0.1 or 5.2 or 9.3 or 14.4
      { startTime: 0.5, duration: 0.5, pitchMidi: 67, amplitude: 0.9 }, // G4: 3.1 or 8.2 or 12.3
    ];

    const openRes = mapDetectedNotesToAlphaTex(notes, {
      tuningId: 'standard',
      bpm: 120,
      timeSignature: '4/4',
      quantize: 8,
      position: 'open',
    });
    const highRes = mapDetectedNotesToAlphaTex(notes, {
      tuningId: 'standard',
      bpm: 120,
      timeSignature: '4/4',
      quantize: 8,
      position: 'high',
    });

    expect(openRes.alphaTex).toContain('0.1.');
    expect(highRes.alphaTex).not.toContain('0.1.');
    // In high position (anchor 12), G4 should land around fret 12 on string 3
    expect(highRes.alphaTex).toContain('12.3.');
  });

  it('maps Midwest Emo FACGCE open chord to all open strings without string collisions', () => {
    // FACGCE open string MIDI notes: [41, 45, 48, 55, 60, 64]
    const chord: DetectedNote[] = [
      { startTime: 0.1, duration: 1.0, pitchMidi: 41, amplitude: 0.9 },
      { startTime: 0.11, duration: 1.0, pitchMidi: 45, amplitude: 0.9 },
      { startTime: 0.1, duration: 1.0, pitchMidi: 55, amplitude: 0.9 },
      { startTime: 0.12, duration: 1.0, pitchMidi: 64, amplitude: 0.9 },
    ];

    const res = mapDetectedNotesToAlphaTex(chord, {
      tuningId: 'facgce',
      bpm: 120,
      timeSignature: '4/4',
      quantize: 8,
      position: 'open',
      maxPolyphony: 4,
    });

    expect(res.noteCount).toBe(4);
    expect(res.alphaTex).toContain('(0.6 0.5 0.3 0.1).');
  });

  it('never assigns two notes of a simultaneous chord to the same string', () => {
    // C major triad: C3(48), E3(52), G3(55), C4(60)
    const chord: DetectedNote[] = [
      { startTime: 0, duration: 0.5, pitchMidi: 48, amplitude: 0.9 },
      { startTime: 0, duration: 0.5, pitchMidi: 52, amplitude: 0.85 },
      { startTime: 0, duration: 0.5, pitchMidi: 55, amplitude: 0.8 },
      { startTime: 0, duration: 0.5, pitchMidi: 60, amplitude: 0.8 },
    ];

    const res = mapDetectedNotesToAlphaTex(chord, {
      tuningId: 'standard',
      bpm: 120,
      timeSignature: '4/4',
      quantize: 8,
      position: 'open',
      maxPolyphony: 4,
    });

    const match = res.alphaTex.match(/\(([^)]+)\)/);
    expect(match).not.toBeNull();
    const strings = match![1].split(' ').map((tok) => tok.split('.')[1]);
    expect(new Set(strings).size).toBe(strings.length);
    expect(strings.length).toBe(4);
  });

  it('filters low-amplitude noise and out-of-guitar-range notes safely', () => {
    const notes: DetectedNote[] = [
      { startTime: 0, duration: 0.2, pitchMidi: 24, amplitude: 0.9 }, // C1: way too low
      { startTime: 0.2, duration: 0.2, pitchMidi: 105, amplitude: 0.9 }, // A7: way too high
      { startTime: 0.4, duration: 0.02, pitchMidi: 60, amplitude: 0.9 }, // too short
      { startTime: 0.6, duration: 0.3, pitchMidi: 60, amplitude: 0.1 }, // too quiet
      { startTime: 0.8, duration: 0.3, pitchMidi: 60, amplitude: 0.8 }, // valid C4
    ];

    const res = mapDetectedNotesToAlphaTex(notes, {
      tuningId: 'standard',
      bpm: 120,
      timeSignature: '4/4',
      quantize: 8,
      position: 'open',
      minAmplitude: 0.25,
      minDurationSec: 0.06,
    });

    expect(res.outOfRangeCount).toBe(2);
    expect(res.filteredCount).toBe(2);
    expect(res.noteCount).toBe(1);
    expect(res.alphaTex).not.toBe('');
  });

  it('returns empty alphaTex gracefully for empty or all-filtered input', () => {
    const res = mapDetectedNotesToAlphaTex([], {
      tuningId: 'standard',
      bpm: 90,
      timeSignature: '4/4',
      quantize: 16,
      position: 'open',
    });
    expect(res.alphaTex).toBe('');
    expect(res.noteCount).toBe(0);
    expect(res.measureCount).toBe(0);
  });

  it('suppresses weak upper-harmonic ghost notes so fundamentals stay in ergonomic low frets', () => {
    // G3(55) + A3(57) with a weak C#6(85) harmonic overtone should not drag A3 up to fret 17 on 6th string
    const notes: DetectedNote[] = [
      { startTime: 0, duration: 0.3, pitchMidi: 55, amplitude: 0.85 },
      { startTime: 0.01, duration: 0.3, pitchMidi: 57, amplitude: 0.8 },
      { startTime: 0.01, duration: 0.2, pitchMidi: 85, amplitude: 0.35 },
    ];
    const res = mapDetectedNotesToAlphaTex(notes, {
      tuningId: 'standard',
      bpm: 100,
      timeSignature: '4/4',
      quantize: 8,
      position: 'open',
      minAmplitude: 0.25,
    });
    expect(res.alphaTex).not.toContain('21.1');
    expect(res.alphaTex).not.toContain('17.6');
    expect(res.noteCount).toBe(2);
  });

  it('builds subpath-safe Basic Pitch offline model URL', () => {
    expect(buildBasicPitchModelUrl('/')).toBe('/models/basic-pitch/model.json');
    expect(buildBasicPitchModelUrl('/ToBeGuitarHero')).toBe(
      '/ToBeGuitarHero/models/basic-pitch/model.json',
    );
    expect(buildBasicPitchModelUrl('/ToBeGuitarHero/')).toBe(
      '/ToBeGuitarHero/models/basic-pitch/model.json',
    );
  });
});

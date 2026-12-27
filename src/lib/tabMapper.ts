import type { TimeSignature } from '../types';
import { clampBpm } from './defaults';
import { TUNING_PRESETS, type TuningPreset } from './musicTheory';

export interface DetectedNote {
  /** Start time in seconds relative to transcribed segment start */
  startTime: number;
  /** Duration in seconds */
  duration: number;
  /** Integer MIDI note number (e.g. 40 = E2, 64 = E4) */
  pitchMidi: number;
  /** Detection confidence / amplitude (0..1) */
  amplitude: number;
}

export type PositionPreference = 'open' | 'mid' | 'high';
export type QuantizeDivision = 8 | 16;

export interface TabMappingOptions {
  tuningId: string;
  bpm: number;
  timeSignature: TimeSignature;
  quantize: QuantizeDivision;
  position: PositionPreference;
  minAmplitude?: number;
  minDurationSec?: number;
  maxPolyphony?: number;
}

export interface TabMappingResult {
  alphaTex: string;
  noteCount: number;
  measureCount: number;
  filteredCount: number;
  outOfRangeCount: number;
}

interface FretCandidate {
  /** 0 = 6th string (lowest), 5 = 1st string (highest) */
  stringIndex: number;
  /** alphaTex string number: 1 = highest, 6 = lowest */
  alphaTexString: number;
  fret: number;
  pitchMidi: number;
}

const MAX_FRET = 22;

function getAnchorConfig(position: PositionPreference): {
  anchorFret: number;
  openBonus: number;
} {
  if (position === 'mid') return { anchorFret: 7, openBonus: -0.6 };
  if (position === 'high') return { anchorFret: 12, openBonus: 0 };
  return { anchorFret: 2, openBonus: -2.2 };
}

function getStepsPerMeasure(ts: TimeSignature, quantize: QuantizeDivision): number {
  if (ts === '3/4') return quantize === 16 ? 12 : 6;
  if (ts === '6/8') return quantize === 16 ? 12 : 6;
  return quantize === 16 ? 16 : 8;
}

function getCandidatesForPitch(pitchMidi: number, tuning: TuningPreset): FretCandidate[] {
  const candidates: FretCandidate[] = [];
  for (let i = 0; i < tuning.midiNotes.length; i++) {
    const fret = pitchMidi - tuning.midiNotes[i];
    if (fret >= 0 && fret <= MAX_FRET) {
      candidates.push({
        stringIndex: i,
        alphaTexString: 6 - i,
        fret,
        pitchMidi,
      });
    }
  }
  return candidates;
}

function scoreSingleCandidate(
  candidate: FretCandidate,
  prevFret: number,
  position: PositionPreference,
): number {
  const { anchorFret, openBonus } = getAnchorConfig(position);
  const anchorPenalty = Math.abs(candidate.fret - anchorFret) * 0.55;
  const shiftPenalty = candidate.fret === 0 ? 0.15 : Math.abs(candidate.fret - prevFret) * 0.85;
  const openAdjust = candidate.fret === 0 ? openBonus : 0;
  const highFretPenalty = candidate.fret > 17 ? (candidate.fret - 17) * 0.8 : 0;
  // Avoid placing notes way up the thick wound bass strings (6th/5th) when clearer treble strings exist
  const woundBassHighPenalty =
    candidate.stringIndex <= 1 && candidate.fret > 12 ? (candidate.fret - 12) * 1.4 : 0;
  return anchorPenalty + shiftPenalty + openAdjust + highFretPenalty + woundBassHighPenalty;
}

/**
 * Assign distinct strings to a simultaneous group of pitches (1..6 notes),
 * minimizing fret span and hand movement from prevFret.
 */
function assignSlotFingering(
  pitches: number[],
  tuning: TuningPreset,
  prevFret: number,
  position: PositionPreference,
): FretCandidate[] {
  const uniqueSorted = Array.from(new Set(pitches)).sort((a, b) => a - b);
  const perPitch = uniqueSorted
    .map((p) => getCandidatesForPitch(p, tuning))
    .filter((list) => list.length > 0);

  if (perPitch.length === 0) return [];

  // Single note fast-path
  if (perPitch.length === 1) {
    let best = perPitch[0][0];
    let bestScore = Infinity;
    for (const cand of perPitch[0]) {
      const s = scoreSingleCandidate(cand, prevFret, position);
      if (s < bestScore) {
        bestScore = s;
        best = cand;
      }
    }
    return [best];
  }

  let bestAssignment: FretCandidate[] = [];
  let bestCost = Infinity;
  const usedStrings = new Uint8Array(6);
  const current: FretCandidate[] = [];

  const search = (idx: number, accCost: number) => {
    if (accCost >= bestCost) return;
    if (idx === perPitch.length) {
      const fretted = current.filter((c) => c.fret > 0).map((c) => c.fret);
      let spanPenalty = 0;
      if (fretted.length >= 2) {
        const span = Math.max(...fretted) - Math.min(...fretted);
        spanPenalty = span <= 4 ? span * 0.7 : 14 + (span - 4) * 5;
      }
      const total = accCost + spanPenalty;
      if (total < bestCost) {
        bestCost = total;
        bestAssignment = current.slice();
      }
      return;
    }

    for (const cand of perPitch[idx]) {
      if (usedStrings[cand.stringIndex]) continue;
      usedStrings[cand.stringIndex] = 1;
      current.push(cand);
      const stepCost = scoreSingleCandidate(cand, prevFret, position);
      search(idx + 1, accCost + stepCost);
      current.pop();
      usedStrings[cand.stringIndex] = 0;
    }
  };

  search(0, 0);

  // Fallback if polyphony exceeded string combinations: greedily pick distinct strings
  if (bestAssignment.length === 0) {
    const taken = new Set<number>();
    const fallback: FretCandidate[] = [];
    for (const list of perPitch) {
      const available = list
        .filter((c) => !taken.has(c.stringIndex))
        .sort(
          (a, b) =>
            scoreSingleCandidate(a, prevFret, position) -
            scoreSingleCandidate(b, prevFret, position),
        );
      if (available.length > 0) {
        taken.add(available[0].stringIndex);
        fallback.push(available[0]);
      }
    }
    return fallback;
  }

  return bestAssignment;
}

/**
 * Decompose a positive number of grid steps into standard alphaTex duration values.
 * For quantize=16: 16->1, 8->2, 4->4, 2->8, 1->16.
 * For quantize=8:  8->1, 4->2, 2->4, 1->8.
 */
function decomposeStepsToDurations(steps: number, quantize: QuantizeDivision): number[] {
  const result: number[] = [];
  let remaining = Math.max(1, Math.floor(steps));
  const table: Array<{ stepCount: number; duration: number }> =
    quantize === 16
      ? [
          { stepCount: 16, duration: 1 },
          { stepCount: 8, duration: 2 },
          { stepCount: 4, duration: 4 },
          { stepCount: 2, duration: 8 },
          { stepCount: 1, duration: 16 },
        ]
      : [
          { stepCount: 8, duration: 1 },
          { stepCount: 4, duration: 2 },
          { stepCount: 2, duration: 4 },
          { stepCount: 1, duration: 8 },
        ];

  while (remaining > 0) {
    const match = table.find((entry) => entry.stepCount <= remaining)!;
    result.push(match.duration);
    remaining -= match.stepCount;
  }
  return result;
}

function formatChordOrNote(notes: FretCandidate[], duration: number): string {
  const ordered = notes.slice().sort((a, b) => b.alphaTexString - a.alphaTexString);
  if (ordered.length === 1) {
    return `${ordered[0].fret}.${ordered[0].alphaTexString}.${duration}`;
  }
  const inner = ordered.map((n) => `${n.fret}.${n.alphaTexString}`).join(' ');
  return `(${inner}).${duration}`;
}

export function mapDetectedNotesToAlphaTex(
  rawNotes: DetectedNote[],
  options: TabMappingOptions,
): TabMappingResult {
  const tuning = TUNING_PRESETS.find((t) => t.id === options.tuningId) ?? TUNING_PRESETS[0];
  const bpm = clampBpm(options.bpm);
  const minAmplitude = options.minAmplitude ?? 0.25;
  const minDurationSec = options.minDurationSec ?? 0.06;
  const maxPolyphony = Math.max(1, Math.min(6, options.maxPolyphony ?? 4));
  const minPitch = Math.min(...tuning.midiNotes);
  const maxPitch = Math.max(...tuning.midiNotes) + MAX_FRET;

  let filteredCount = 0;
  let outOfRangeCount = 0;

  const validNotes: DetectedNote[] = [];
  for (const n of rawNotes) {
    if (
      !Number.isFinite(n.startTime) ||
      !Number.isFinite(n.duration) ||
      !Number.isFinite(n.pitchMidi) ||
      !Number.isFinite(n.amplitude)
    ) {
      filteredCount++;
      continue;
    }
    if (n.amplitude < minAmplitude || n.duration < minDurationSec) {
      filteredCount++;
      continue;
    }
    const roundedMidi = Math.round(n.pitchMidi);
    if (roundedMidi < minPitch || roundedMidi > maxPitch) {
      outOfRangeCount++;
      continue;
    }
    validNotes.push({
      startTime: Math.max(0, n.startTime),
      duration: n.duration,
      pitchMidi: roundedMidi,
      amplitude: n.amplitude,
    });
  }

  if (validNotes.length === 0) {
    return {
      alphaTex: '',
      noteCount: 0,
      measureCount: 0,
      filteredCount,
      outOfRangeCount,
    };
  }

  const firstStart = Math.min(...validNotes.map((n) => n.startTime));
  const stepSec = (60 / bpm) * (4 / options.quantize);

  // Group notes into quantized grid slots
  const slotMap = new Map<number, DetectedNote[]>();
  let maxSlot = 0;
  for (const note of validNotes) {
    const slot = Math.max(0, Math.round((note.startTime - firstStart) / stepSec));
    maxSlot = Math.max(maxSlot, slot);
    const list = slotMap.get(slot);
    if (list) {
      list.push(note);
    } else {
      slotMap.set(slot, [note]);
    }
  }

  const stepsPerMeasure = getStepsPerMeasure(options.timeSignature, options.quantize);
  const measureCount = Math.max(1, Math.ceil((maxSlot + 1) / stepsPerMeasure));

  // Assign playable frets slot-by-slot tracking hand position
  const assignedBySlot = new Map<number, { notes: FretCandidate[]; targetSteps: number }>();
  let prevFret = getAnchorConfig(options.position).anchorFret;
  let mappedNoteCount = 0;

  const sortedSlots = Array.from(slotMap.keys()).sort((a, b) => a - b);
  for (const slot of sortedSlots) {
    const bucket = slotMap.get(slot)!;
    // Deduplicate same pitch keeping strongest amplitude
    const byPitch = new Map<number, DetectedNote>();
    for (const n of bucket) {
      const existing = byPitch.get(n.pitchMidi);
      if (!existing || n.amplitude > existing.amplitude) {
        byPitch.set(n.pitchMidi, n);
      }
    }
    const sortedByAmp = Array.from(byPitch.values()).sort((a, b) => b.amplitude - a.amplitude);
    const strongest = sortedByAmp[0];
    // Suppress weak upper-harmonic ghost overtones (> 19 semitones above a strong fundamental)
    // that would otherwise drag an entire chord far up the neck.
    const cleaned = sortedByAmp.filter((n) => {
      if (n === strongest) return true;
      const semitoneGap = n.pitchMidi - strongest.pitchMidi;
      if (semitoneGap >= 19 && n.amplitude < strongest.amplitude * 0.72) {
        return false;
      }
      return true;
    });
    const topNotes = cleaned.slice(0, maxPolyphony);

    const assigned = assignSlotFingering(
      topNotes.map((n) => n.pitchMidi),
      tuning,
      prevFret,
      options.position,
    );
    if (assigned.length === 0) continue;

    mappedNoteCount += assigned.length;
    const fretted = assigned.filter((c) => c.fret > 0);
    if (fretted.length > 0) {
      prevFret = fretted.reduce((sum, c) => sum + c.fret, 0) / fretted.length;
    }

    const avgDurSec = topNotes.reduce((sum, n) => sum + n.duration, 0) / topNotes.length;
    const targetSteps = Math.max(1, Math.round(avgDurSec / stepSec));
    assignedBySlot.set(slot, { notes: assigned, targetSteps });
  }

  // Render measure-by-measure alphaTex tokens
  const measures: string[] = [];
  for (let m = 0; m < measureCount; m++) {
    const mStart = m * stepsPerMeasure;
    const mEnd = mStart + stepsPerMeasure;
    const tokens: string[] = [];
    let cursor = mStart;

    while (cursor < mEnd) {
      const entry = assignedBySlot.get(cursor);
      if (!entry) {
        // Count consecutive empty steps up to next note or end of measure
        let emptyEnd = cursor + 1;
        while (emptyEnd < mEnd && !assignedBySlot.has(emptyEnd)) {
          emptyEnd++;
        }
        const restDurs = decomposeStepsToDurations(emptyEnd - cursor, options.quantize);
        restDurs.forEach((d) => tokens.push(`r.${d}`));
        cursor = emptyEnd;
        continue;
      }

      // Compute available span until next note in this measure or end of measure
      let nextSlot = cursor + 1;
      while (nextSlot < mEnd && !assignedBySlot.has(nextSlot)) {
        nextSlot++;
      }
      const availableSteps = nextSlot - cursor;
      const playSteps = Math.min(availableSteps, Math.max(1, entry.targetSteps));
      const noteDurs = decomposeStepsToDurations(playSteps, options.quantize);

      // Emit primary note with its largest duration, then fill any remaining playSteps as rests
      // (keeps alphaTex concise and avoids noisy tied repeats on rough AI drafts)
      const primaryDur = noteDurs[0];
      const primarySteps = options.quantize / primaryDur;
      tokens.push(formatChordOrNote(entry.notes, primaryDur));
      cursor += primarySteps;
    }

    measures.push(tokens.join(' '));
  }

  // Group 4 measures per line for readable editing
  const lines: string[] = [];
  for (let i = 0; i < measures.length; i += 4) {
    lines.push(`${measures.slice(i, i + 4).join(' | ')} |`);
  }

  return {
    alphaTex: lines.join('\n'),
    noteCount: mappedNoteCount,
    measureCount,
    filteredCount,
    outOfRangeCount,
  };
}

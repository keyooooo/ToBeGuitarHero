import type { GuitarRiff, PracticeDrill } from '../types';
import { clampBpm } from './defaults';
import { TUNING_PRESETS } from './musicTheory';

export type SuggestedDrill = Omit<PracticeDrill, 'id'>;
export type SuggestedRiff = Omit<GuitarRiff, 'id' | 'createdAt' | 'updatedAt'>;

export interface ParsedAiProposals {
  cleanMarkdown: string;
  drills: SuggestedDrill[];
  riffs: SuggestedRiff[];
}

const VALID_CATEGORIES = new Set<PracticeDrill['category']>(['technique', 'rhythm', 'theory', 'song']);
const VALID_TUNING_IDS = new Set(TUNING_PRESETS.map((t) => t.id));

const FENCE_RE = /```(guitar-drill|guitar-riff)\s*\n([\s\S]*?)```/g;

function normalizeSuggestedDrill(raw: unknown): SuggestedDrill | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  const category = VALID_CATEGORIES.has(obj.category as PracticeDrill['category'])
    ? (obj.category as PracticeDrill['category'])
    : 'technique';
  const currentBpm = typeof obj.currentBpm === 'number' ? clampBpm(obj.currentBpm) : 76;
  const targetBpm = typeof obj.targetBpm === 'number' ? clampBpm(obj.targetBpm) : Math.min(240, currentBpm + 20);
  const targetMinutes =
    typeof obj.targetMinutes === 'number' && Number.isFinite(obj.targetMinutes)
      ? Math.max(1, Math.min(90, Math.round(obj.targetMinutes)))
      : 5;
  return {
    title: obj.title.trim(),
    category,
    targetMinutes,
    currentBpm,
    targetBpm,
    notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
  };
}

function normalizeSuggestedRiff(raw: unknown): SuggestedRiff | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  if (typeof obj.alphaTex !== 'string' || !obj.alphaTex.trim()) return null;
  const tuningId =
    typeof obj.tuningId === 'string' && VALID_TUNING_IDS.has(obj.tuningId)
      ? obj.tuningId
      : 'standard';
  return {
    title: obj.title.trim(),
    style: typeof obj.style === 'string' && obj.style.trim() ? obj.style.trim() : '综合',
    tuningId,
    bpm: typeof obj.bpm === 'number' ? clampBpm(obj.bpm) : 90,
    alphaTex: obj.alphaTex.trim(),
    notes: typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim() : undefined,
  };
}

/**
 * Extracts structured `guitar-drill` and `guitar-riff` JSON fenced blocks from an AI reply.
 * Malformed JSON blocks are safely left untouched in the prose instead of breaking rendering.
 */
export function parseAiProposals(markdown: string): ParsedAiProposals {
  const drills: SuggestedDrill[] = [];
  const riffs: SuggestedRiff[] = [];

  const cleanMarkdown = markdown
    .replace(FENCE_RE, (fullMatch, kind: string, jsonBody: string) => {
      try {
        const parsed = JSON.parse(jsonBody.trim()) as unknown;
        const items = Array.isArray(parsed) ? parsed : [parsed];
        let matchedAny = false;

        if (kind === 'guitar-drill') {
          for (const item of items) {
            const drill = normalizeSuggestedDrill(item);
            if (drill) {
              drills.push(drill);
              matchedAny = true;
            }
          }
        } else if (kind === 'guitar-riff') {
          for (const item of items) {
            const riff = normalizeSuggestedRiff(item);
            if (riff) {
              riffs.push(riff);
              matchedAny = true;
            }
          }
        }

        return matchedAny ? '' : fullMatch;
      } catch {
        return fullMatch;
      }
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanMarkdown, drills, riffs };
}

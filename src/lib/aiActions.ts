import type { GuitarRiff, PracticeDrill } from '../types';
import { normalizeDrillPayload, normalizeRiffPayload } from './defaults';

export type SuggestedDrill = Omit<PracticeDrill, 'id'>;
export type SuggestedRiff = Omit<GuitarRiff, 'id' | 'createdAt' | 'updatedAt'>;

export interface ParsedAiProposals {
  cleanMarkdown: string;
  drills: SuggestedDrill[];
  riffs: SuggestedRiff[];
}

const FENCE_RE = /```(guitar-drill|guitar-riff)[ \t]*\r?\n([\s\S]*?)```/g;

/**
 * Extracts structured `guitar-drill` and `guitar-riff` JSON fenced blocks from an AI reply.
 * Malformed or unclosed streaming blocks are safely left untouched instead of breaking rendering.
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
            const drill = normalizeDrillPayload(item);
            if (drill) {
              drills.push(drill);
              matchedAny = true;
            }
          }
        } else if (kind === 'guitar-riff') {
          for (const item of items) {
            const riff = normalizeRiffPayload(item);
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

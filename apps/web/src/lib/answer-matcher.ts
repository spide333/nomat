import { normalizeForMatch } from '@nomat/shared';
import type { AnswerSlot } from './room-types';

const FUZZ_DISTANCE = 1;

/**
 * Optimal String Alignment distance (restricted Damerau-Levenshtein).
 * Counts adjacent transpositions as a single edit, so "bluemnig" → "blueming"
 * is distance 1 rather than 2 under standard Levenshtein.
 */
function osaDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  // Flat row-major buffer; safer for strict noUncheckedIndexedAccess than nested arrays.
  const w = n + 1;
  const d = new Array<number>((m + 1) * w);
  for (let i = 0; i <= m; i++) d[i * w] = i;
  for (let j = 0; j <= n; j++) d[j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      const del = (d[(i - 1) * w + j] as number) + 1;
      const ins = (d[i * w + (j - 1)] as number) + 1;
      const sub = (d[(i - 1) * w + (j - 1)] as number) + cost;
      let best = Math.min(del, ins, sub);
      if (
        i > 1 &&
        j > 1 &&
        a.charAt(i - 1) === b.charAt(j - 2) &&
        a.charAt(i - 2) === b.charAt(j - 1)
      ) {
        const trans = (d[(i - 2) * w + (j - 2)] as number) + cost;
        if (trans < best) best = trans;
      }
      d[i * w + j] = best;
    }
  }
  return d[m * w + n] as number;
}

export interface SongMatchData {
  title_normalized: string;
  artist_normalized: string;
  title_aliases: string[];
  artist_aliases: string[];
}

export interface MatchResult {
  slot: AnswerSlot | null;
  distance: number; // 0 for exact, 1 for fuzzy, Infinity for no match
}

export function matchSlot(raw: string, song: SongMatchData): MatchResult {
  const input = normalizeForMatch(raw);
  if (!input) return { slot: null, distance: Infinity };

  // Build candidate sets (normalized)
  const titleSet = new Set<string>([song.title_normalized, ...song.title_aliases.map(normalizeForMatch)]);
  const artistSet = new Set<string>([song.artist_normalized, ...song.artist_aliases.map(normalizeForMatch)]);

  // Exact match takes precedence
  if (titleSet.has(input)) return { slot: 'title', distance: 0 };
  if (artistSet.has(input)) return { slot: 'artist', distance: 0 };

  // Fuzzy (distance ≤ 1) — checked against canonical + all aliases so that
  // e.g. a Korean typo of a Korean alias still resolves correctly.
  const titleCandidates = [song.title_normalized, ...song.title_aliases.map(normalizeForMatch)];
  if (titleCandidates.some(c => osaDistance(input, c) <= FUZZ_DISTANCE)) {
    return { slot: 'title', distance: 1 };
  }
  const artistCandidates = [song.artist_normalized, ...song.artist_aliases.map(normalizeForMatch)];
  if (artistCandidates.some(c => osaDistance(input, c) <= FUZZ_DISTANCE)) {
    return { slot: 'artist', distance: 1 };
  }

  return { slot: null, distance: Infinity };
}

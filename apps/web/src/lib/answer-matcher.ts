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
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,       // deletion
        d[i][j - 1] + 1,       // insertion
        d[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + cost); // transposition
      }
    }
  }
  return d[m][n];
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

import { normalizeForMatch, type SeedSong } from '@nomat/shared';

/**
 * Dedupe by (normalized title, normalized artist). When a song appears in
 * multiple yearly charts, keep the entry from the *earliest* year (which is
 * almost always the year of release).
 */
export function dedupeSongs(input: SeedSong[]): SeedSong[] {
  const byKey = new Map<string, SeedSong>();
  for (const song of input) {
    const key = `${normalizeForMatch(song.title)}|${normalizeForMatch(song.artist)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, song);
      continue;
    }
    if (song.year < existing.year) {
      byKey.set(key, song);
    }
  }
  return Array.from(byKey.values());
}

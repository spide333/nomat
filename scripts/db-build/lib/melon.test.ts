import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMelonYearlyChart } from './melon.js';

const fixture = readFileSync(
  join(import.meta.dirname, '../data/fixtures/melon-2019.html'),
  'utf8',
);

describe('parseMelonYearlyChart', () => {
  it('returns at least 50 entries', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    expect(songs.length).toBeGreaterThanOrEqual(50);
  });

  it('every entry has title, artist, year, and rank', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    for (const s of songs) {
      expect(s.title).toBeTypeOf('string');
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.artist).toBeTypeOf('string');
      expect(s.artist.length).toBeGreaterThan(0);
      expect(s.year).toBe(2019);
      expect(s.source_rank).toBeGreaterThan(0);
    }
  });

  it('ranks are ascending and contiguous from 1', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    for (let i = 0; i < songs.length; i++) {
      expect(songs[i]!.source_rank).toBe(i + 1);
    }
  });

  it('trims whitespace from title and artist', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    for (const s of songs) {
      expect(s.title).toBe(s.title.trim());
      expect(s.artist).toBe(s.artist.trim());
    }
  });
});

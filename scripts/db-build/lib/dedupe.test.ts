import { describe, it, expect } from 'vitest';
import { dedupeSongs } from './dedupe.js';
import type { SeedSong } from '@nomat/shared';

describe('dedupeSongs', () => {
  it('drops exact duplicates, keeps earliest year', () => {
    const input: SeedSong[] = [
      { title: '라일락', artist: '아이유', year: 2021, source_rank: 5 },
      { title: '라일락', artist: '아이유', year: 2022, source_rank: 8 },
    ];
    const out = dedupeSongs(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.year).toBe(2021);
    expect(out[0]!.source_rank).toBe(5);
  });

  it('matches across case / spacing / parens', () => {
    const input: SeedSong[] = [
      { title: 'Lilac', artist: 'IU', year: 2021, source_rank: 3 },
      { title: 'lilac (Lilac)', artist: 'iu', year: 2021, source_rank: 4 },
    ];
    expect(dedupeSongs(input)).toHaveLength(1);
  });

  it('keeps distinct songs', () => {
    const input: SeedSong[] = [
      { title: '라일락', artist: '아이유', year: 2021, source_rank: 1 },
      { title: 'Celebrity', artist: '아이유', year: 2021, source_rank: 2 },
    ];
    expect(dedupeSongs(input)).toHaveLength(2);
  });

  it('when years differ, keeps the lower rank from the earliest year', () => {
    const input: SeedSong[] = [
      { title: 'X', artist: 'A', year: 2020, source_rank: 50 },
      { title: 'X', artist: 'A', year: 2019, source_rank: 80 },
    ];
    const out = dedupeSongs(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.year).toBe(2019);
    expect(out[0]!.source_rank).toBe(80);
  });
});

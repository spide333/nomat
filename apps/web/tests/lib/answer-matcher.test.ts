import { describe, it, expect } from 'vitest';
import { matchSlot } from '@/lib/answer-matcher';

const song = {
  title: 'Blueming',
  artist: '아이유',
  title_normalized: 'blueming',
  artist_normalized: '아이유',
  title_aliases: ['Blueming', '블루밍'],
  artist_aliases: ['IU'],
};

describe('matchSlot', () => {
  it('matches canonical title exactly', () => {
    expect(matchSlot('Blueming', song).slot).toBe('title');
  });
  it('matches title via alias', () => {
    expect(matchSlot('블루밍', song).slot).toBe('title');
  });
  it('matches canonical artist exactly', () => {
    expect(matchSlot('아이유', song).slot).toBe('artist');
  });
  it('matches artist via alias (case insensitive)', () => {
    expect(matchSlot('iu', song).slot).toBe('artist');
  });
  it('tolerates Levenshtein distance 1 typo', () => {
    expect(matchSlot('Bluemnig', song).slot).toBe('title'); // transposed letters
    expect(matchSlot('블루링', song).slot).toBe('title');     // 1-char Korean typo
  });
  it('rejects unrelated input', () => {
    expect(matchSlot('Dynamite', song).slot).toBeNull();
  });
  it('does NOT match abbreviations', () => {
    expect(matchSlot('블', song).slot).toBeNull(); // 1 char — distance > 1 from "블루밍"
  });
  it('strips parens before matching', () => {
    expect(matchSlot('Blueming (M/V)', song).slot).toBe('title');
  });
  it('handles empty input', () => {
    expect(matchSlot('', song).slot).toBeNull();
    expect(matchSlot('   ', song).slot).toBeNull();
  });
});

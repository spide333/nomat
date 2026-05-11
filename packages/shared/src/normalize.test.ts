import { describe, it, expect } from 'vitest';
import { normalizeForMatch } from './normalize.js';

describe('normalizeForMatch', () => {
  it('lowercases ASCII', () => {
    expect(normalizeForMatch('Lilac')).toBe('lilac');
  });

  it('removes all whitespace', () => {
    expect(normalizeForMatch('강남 스타일')).toBe('강남스타일');
    expect(normalizeForMatch('  hello\tworld\n')).toBe('helloworld');
  });

  it('removes punctuation', () => {
    expect(normalizeForMatch("Don't! Stop.")).toBe('dontstop');
    expect(normalizeForMatch('I.U.')).toBe('iu');
  });

  it('removes parenthesized substrings entirely', () => {
    expect(normalizeForMatch('라일락 (Lilac)')).toBe('라일락');
    expect(normalizeForMatch('Boy With Luv (feat. Halsey)')).toBe('boywithluv');
    expect(normalizeForMatch('Love Yourself 結 Answer')).toBe('loveyourself結answer');
  });

  it('handles square and curly brackets too', () => {
    expect(normalizeForMatch('Song [Remix]')).toBe('song');
    expect(normalizeForMatch('Song {Live}')).toBe('song');
  });

  it('preserves Hangul without jamo decomposition', () => {
    expect(normalizeForMatch('아이유')).toBe('아이유');
    expect(normalizeForMatch('아 이 유')).toBe('아이유');
  });

  it('is idempotent', () => {
    const once = normalizeForMatch('라일락 (Lilac)');
    expect(normalizeForMatch(once)).toBe(once);
  });

  it('handles empty and whitespace-only input', () => {
    expect(normalizeForMatch('')).toBe('');
    expect(normalizeForMatch('   ')).toBe('');
  });

  it('removes typographic dashes and special punctuation', () => {
    expect(normalizeForMatch('hello–world')).toBe('helloworld'); // en dash U+2013
    expect(normalizeForMatch('hello—world')).toBe('helloworld'); // em dash U+2014
    expect(normalizeForMatch('hello…')).toBe('hello');           // ellipsis U+2026
    expect(normalizeForMatch('hello·world')).toBe('helloworld'); // middle dot U+00B7
  });
});

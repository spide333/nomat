import { describe, it, expect } from 'vitest';
import { pickSnippetStart } from '@/lib/snippet-selector';

describe('pickSnippetStart', () => {
  it('start: always 0', () => {
    expect(pickSnippetStart('start', { most_replayed: 80, duration: 220 })).toBe(0);
    expect(pickSnippetStart('start', { most_replayed: null, duration: 220 })).toBe(0);
  });

  it('easy: returns most_replayed when present', () => {
    expect(pickSnippetStart('easy', { most_replayed: 75, duration: 220 })).toBe(75);
  });
  it('easy: falls back to 60s when most_replayed null', () => {
    expect(pickSnippetStart('easy', { most_replayed: null, duration: 220 })).toBe(60);
  });

  it('normal: 15s before most_replayed', () => {
    expect(pickSnippetStart('normal', { most_replayed: 80, duration: 220 })).toBe(65);
  });
  it('normal: clamps to 0 when most_replayed < 15s', () => {
    expect(pickSnippetStart('normal', { most_replayed: 10, duration: 200 })).toBe(0);
  });
  it('normal: falls back to (60 - 15) = 45s when most_replayed null', () => {
    expect(pickSnippetStart('normal', { most_replayed: null, duration: 220 })).toBe(45);
  });

  it('hard: duration - 30 (outro)', () => {
    expect(pickSnippetStart('hard', { most_replayed: 80, duration: 220 })).toBe(190);
  });
  it('hard: clamps to 0 when duration < 30s', () => {
    expect(pickSnippetStart('hard', { most_replayed: null, duration: 25 })).toBe(0);
  });

  it('global clamp: result is always in [0, duration-5]', () => {
    // easy on a 60s song with most_replayed=80 → clamp to 55
    expect(pickSnippetStart('easy', { most_replayed: 80, duration: 60 })).toBe(55);
    // hard on a 30s song → would be 0, clamps to 0 (lower bound)
    expect(pickSnippetStart('hard', { most_replayed: null, duration: 30 })).toBe(0);
  });

  it('random: deterministic with seeded rand picks one of the 4 outputs', () => {
    const song = { most_replayed: 90, duration: 220 };
    // rand=0 → first option (start=0), rand=0.99 → last option (hard=190)
    expect(pickSnippetStart('random', song, () => 0)).toBe(0);     // start
    expect(pickSnippetStart('random', song, () => 0.26)).toBe(90); // easy (90)
    expect(pickSnippetStart('random', song, () => 0.51)).toBe(75); // normal (90-15)
    expect(pickSnippetStart('random', song, () => 0.76)).toBe(190);// hard (220-30)
  });
});

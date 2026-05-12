import { describe, it, expect } from 'vitest';
import { generateRoomCode, isValidRoomCode } from '@/lib/room-code';

describe('generateRoomCode', () => {
  it('returns 6 characters', () => {
    expect(generateRoomCode().length).toBe(6);
  });
  it('uses only A-Z 0-9 (uppercase, no confusable I,O,0,1)', () => {
    for (let i = 0; i < 100; i++) {
      expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    }
  });
  it('generates many distinct values (>=99 of 100 unique)', () => {
    const codes = new Set();
    for (let i = 0; i < 100; i++) codes.add(generateRoomCode());
    expect(codes.size).toBeGreaterThanOrEqual(99);
  });
});

describe('isValidRoomCode', () => {
  it('accepts valid codes', () => {
    expect(isValidRoomCode('ABC234')).toBe(true);
    expect(isValidRoomCode('ZZZZZZ')).toBe(true);
  });
  it('rejects wrong length', () => {
    expect(isValidRoomCode('ABC23')).toBe(false);
    expect(isValidRoomCode('ABCDEFG')).toBe(false);
  });
  it('rejects forbidden characters', () => {
    expect(isValidRoomCode('ABCI23')).toBe(false); // I excluded
    expect(isValidRoomCode('ABCO23')).toBe(false); // O excluded
    expect(isValidRoomCode('ABC012')).toBe(false); // 0 and 1 excluded
    expect(isValidRoomCode('abcdef')).toBe(false); // lowercase
  });
});

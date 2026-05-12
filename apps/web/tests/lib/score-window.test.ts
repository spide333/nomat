import { describe, it, expect } from 'vitest';
import { computeSlotPoints } from '@/lib/score-window';

describe('computeSlotPoints', () => {
  it('first correct answer → 1.0pt', () => {
    expect(computeSlotPoints({ existing_winners: [], now_ms: 100 })).toEqual({ points: 1.0, accepted: true });
  });
  it('within 500ms of first → 0.5pt', () => {
    expect(computeSlotPoints({ existing_winners: [{ t_ms: 100, points: 1.0 }], now_ms: 600 })).toEqual({ points: 0.5, accepted: true });
  });
  it('exactly at 500ms boundary → 0.5pt (inclusive)', () => {
    expect(computeSlotPoints({ existing_winners: [{ t_ms: 100, points: 1.0 }], now_ms: 600 })).toEqual({ points: 0.5, accepted: true });
  });
  it('after 500ms → 0pt, slot closed', () => {
    expect(computeSlotPoints({ existing_winners: [{ t_ms: 100, points: 1.0 }], now_ms: 700 })).toEqual({ points: 0, accepted: false });
  });
  it('second 0.5 winner already present → 0pt for third', () => {
    expect(
      computeSlotPoints({
        existing_winners: [
          { t_ms: 100, points: 1.0 },
          { t_ms: 300, points: 0.5 },
        ],
        now_ms: 400,
      }),
    ).toEqual({ points: 0, accepted: false });
  });
});

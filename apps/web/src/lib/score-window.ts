const TIE_WINDOW_MS = 500;

export interface ExistingWinner {
  t_ms: number;
  points: 1.0 | 0.5;
}

export interface ScoreInput {
  existing_winners: ExistingWinner[];
  now_ms: number;
}

export interface ScoreResult {
  points: 1.0 | 0.5 | 0;
  accepted: boolean;
}

export function computeSlotPoints(input: ScoreInput): ScoreResult {
  const { existing_winners, now_ms } = input;
  if (existing_winners.length === 0) {
    return { points: 1.0, accepted: true };
  }
  if (existing_winners.length >= 2) {
    return { points: 0, accepted: false };
  }
  const first = existing_winners[0]!;
  if (now_ms - first.t_ms <= TIE_WINDOW_MS) {
    return { points: 0.5, accepted: true };
  }
  return { points: 0, accepted: false };
}

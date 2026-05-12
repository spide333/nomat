import type { AudioDifficulty } from './room-types';

const DEFAULT_MOST_REPLAYED_FALLBACK = 60;
const NORMAL_LEAD_SEC = 15;       // normal plays this many seconds BEFORE the hook
const HARD_FROM_END_SEC = 30;     // hard starts this many seconds before song end
const SAFETY_END_BUFFER = 5;      // clamp upper bound so playback doesn't run past end

export interface SongTiming {
  most_replayed: number | null;
  duration: number;
}

type ConcreteDifficulty = Exclude<AudioDifficulty, 'random'>;
const CONCRETE: ConcreteDifficulty[] = ['start', 'easy', 'normal', 'hard'];

export function pickSnippetStart(
  difficulty: AudioDifficulty,
  song: SongTiming,
  rand: () => number = Math.random,
): number {
  const real: ConcreteDifficulty =
    difficulty === 'random' ? CONCRETE[Math.floor(rand() * CONCRETE.length)]! : difficulty;

  let start: number;
  switch (real) {
    case 'start':
      start = 0;
      break;
    case 'easy':
      start = song.most_replayed ?? DEFAULT_MOST_REPLAYED_FALLBACK;
      break;
    case 'normal':
      start = (song.most_replayed ?? DEFAULT_MOST_REPLAYED_FALLBACK) - NORMAL_LEAD_SEC;
      break;
    case 'hard':
      start = song.duration - HARD_FROM_END_SEC;
      break;
  }

  start = Math.floor(start);
  const upper = Math.max(0, song.duration - SAFETY_END_BUFFER);
  return Math.max(0, Math.min(upper, start));
}

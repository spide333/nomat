import { normalizeForMatch, type SeedSong, type ExtraQuiz } from '@nomat/shared';
import { generateExtraQuizViaClaude } from './claude.js';

const YEAR_WINDOW = 5;

/** Returns a "same artist, different hit" quiz, or null if no candidate. */
export function sameArtistHitQuiz(target: SeedSong, corpus: SeedSong[]): ExtraQuiz | null {
  const targetArtistN = normalizeForMatch(target.artist);
  const targetTitleN = normalizeForMatch(target.title);
  const candidates = corpus
    .filter((s) => {
      if (normalizeForMatch(s.artist) !== targetArtistN) return false;
      if (normalizeForMatch(s.title) === targetTitleN) return false;
      if (Math.abs(s.year - target.year) > YEAR_WINDOW) return false;
      return true;
    })
    .sort((a, b) => {
      // Prefer same year, then lower (better) rank.
      const dA = Math.abs(a.year - target.year);
      const dB = Math.abs(b.year - target.year);
      if (dA !== dB) return dA - dB;
      return (a.source_rank ?? 999) - (b.source_rank ?? 999);
    });
  if (candidates.length === 0) return null;
  const chosen = candidates[0]!;
  return {
    type: 'same_artist_hit',
    question: `이 곡과 같은 시기에 ${target.artist}가 발표한 또 다른 히트곡 한 곡을 답하시오.`,
    answer: chosen.title,
    source: `corpus:${chosen.year}:rank${chosen.source_rank}`,
  };
}

export async function aiGeneratedQuiz(
  target: SeedSong,
): Promise<ExtraQuiz | null> {
  const res = await generateExtraQuizViaClaude(target);
  if (res.skip || !res.question || !res.answer) return null;
  return {
    type: 'ai_generated',
    question: res.question,
    answer: res.answer,
    source: 'claude:sonnet-4-6',
  };
}

/** Pick which quizzes to attach to a song. Order: prefer E (cheap), then G if missing. */
export async function buildQuizzesForSong(
  target: SeedSong,
  corpus: SeedSong[],
): Promise<ExtraQuiz[]> {
  const out: ExtraQuiz[] = [];
  const e = sameArtistHitQuiz(target, corpus);
  if (e) out.push(e);
  if (out.length === 0) {
    const g = await aiGeneratedQuiz(target);
    if (g) out.push(g);
  }
  return out;
}

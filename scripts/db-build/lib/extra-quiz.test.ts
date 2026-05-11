import { describe, it, expect, vi } from 'vitest';
import { sameArtistHitQuiz } from './extra-quiz.js';
import type { SeedSong } from '@nomat/shared';

vi.mock('./claude.js', () => ({
  generateExtraQuizViaClaude: vi.fn().mockResolvedValue({
    question: '이 곡이 수록된 OST의 작품 장르는?',
    answer: '드라마',
  }),
}));

const corpus: SeedSong[] = [
  { title: '라일락', artist: '아이유', year: 2021, source_rank: 5 },
  { title: 'Celebrity', artist: '아이유', year: 2021, source_rank: 2 },
  { title: 'Blueming', artist: '아이유', year: 2019, source_rank: 12 },
  { title: '가시나', artist: '선미', year: 2017, source_rank: 6 },
];

describe('sameArtistHitQuiz', () => {
  it('returns a quiz when another hit by same artist exists within ±5 years', () => {
    const target = corpus[0]!; // 라일락 2021
    const quiz = sameArtistHitQuiz(target, corpus);
    expect(quiz).not.toBeNull();
    expect(quiz!.type).toBe('same_artist_hit');
    // Question references the artist; answer is another song.
    expect(quiz!.question).toContain('아이유');
    expect(['Celebrity', 'Blueming']).toContain(quiz!.answer);
  });

  it('prefers same-year hits when available', () => {
    const target = corpus[0]!; // 라일락 2021
    const quiz = sameArtistHitQuiz(target, corpus);
    expect(quiz!.answer).toBe('Celebrity'); // same year, lower rank
  });

  it('returns null when no other hit exists in range', () => {
    expect(sameArtistHitQuiz(corpus[3]!, corpus)).toBeNull(); // 선미 has only 1 song
  });

  it('does not return the target itself', () => {
    const target = corpus[1]!;
    const quiz = sameArtistHitQuiz(target, corpus);
    expect(quiz?.answer).not.toBe('Celebrity');
  });
});

describe('buildQuizzesForSong', () => {
  it('prefers same_artist_hit when available', async () => {
    const { buildQuizzesForSong } = await import('./extra-quiz.js');
    const quizzes = await buildQuizzesForSong(corpus[0]!, corpus);
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0]!.type).toBe('same_artist_hit');
  });

  it('falls back to ai_generated when no same-artist hit exists', async () => {
    const { buildQuizzesForSong } = await import('./extra-quiz.js');
    const onlyOne: SeedSong[] = [{ title: '가시나', artist: '선미', year: 2017, source_rank: 6 }];
    const quizzes = await buildQuizzesForSong(onlyOne[0]!, onlyOne);
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0]!.type).toBe('ai_generated');
  });
});

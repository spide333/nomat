export interface SeedSong {
  title: string;
  artist: string;
  year: number;
  source_rank?: number;
}

export interface YoutubeMatch {
  video_id: string;
  duration_sec: number;
  match_score: number;
  candidate_title: string;
  candidate_channel: string;
}

export interface MostReplayed {
  start_sec: number;
  end_sec: number;
}

export type ExtraQuizType = 'same_artist_hit' | 'ost' | 'ai_generated';

export interface ExtraQuiz {
  type: ExtraQuizType;
  question: string;
  answer: string;
  source?: string;
}

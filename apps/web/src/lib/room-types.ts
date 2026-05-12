export type RoomStatus = 'lobby' | 'in_game' | 'ended';
/** Audio snippet difficulty — where in the song to start playback. */
export type AudioDifficulty = 'start' | 'easy' | 'normal' | 'hard' | 'random';
/** Song pool difficulty — which slice of the popularity_rank corpus to draw from. */
export type SongDifficulty = 'easy' | 'normal' | 'hard' | 'very_hard';
export type AnswerMode = 'title_only' | 'artist_only' | 'title_and_artist';
export type AnswerSlot = 'title' | 'artist';

/** popularity_percentile ranges per song-pool difficulty. Inclusive on both ends. */
export const SONG_PERCENTILE_RANGE: Record<SongDifficulty, [number, number]> = {
  easy: [0.0, 0.2],        // top 20% per year
  normal: [0.0, 0.5],      // top 50%
  hard: [0.0, 1.0],        // all
  very_hard: [0.5, 1.0],   // bottom 50%
};

export interface RoomSettings {
  round_count: number;          // 5..25, default 15
  max_duration_sec: number;     // default 30
  year_range: [number, number]; // e.g., [2010, 2019]
  audio_difficulty: AudioDifficulty;  // default 'easy'
  song_difficulty: SongDifficulty;    // default 'normal'
  answer_mode: AnswerMode;      // default 'title_and_artist'
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  round_count: 15,
  max_duration_sec: 30,
  year_range: [1990, 2026],
  audio_difficulty: 'easy',
  song_difficulty: 'normal',
  answer_mode: 'title_and_artist',
};

export interface RoomPlayer {
  id: string;
  user_id: string | null;
  guest_session_id: string | null;
  display_name: string;
  is_ready: boolean;
  joined_at: string;
}

export interface Room {
  id: string;
  code: string;
  host_id: string | null;
  host_guest_session: string | null;
  type: 'private';
  status: RoomStatus;
  settings: RoomSettings;
  created_at: string;
}

export interface Round {
  id: string;
  game_id: string;
  round_index: number;
  song_id: string;
  snippet_start_sec: number;
  snippet_max_duration_sec: number;
  started_at: string;          // server timestamp
  ended_at: string | null;
  slot_winners: SlotWinners;
}

export interface SlotWinner {
  room_player_id: string;
  display_name: string;
  points: 1.0 | 0.5;
  t_ms: number;                // ms since round started
}

export interface SlotWinners {
  title: SlotWinner[];         // empty until first correct; up to two entries (1st + 2nd in window)
  artist: SlotWinner[];
}

export interface RoundAnswer {
  id: string;
  round_id: string;
  room_player_id: string;
  slot: AnswerSlot;
  raw_input: string;
  matched: boolean;
  points_awarded: number;
  server_received_at: string;
}

export interface Game {
  id: string;
  room_id: string;
  started_at: string;
  ended_at: string | null;
  final_scores: FinalScores | null;
}

export interface FinalScores {
  rankings: Array<{
    room_player_id: string;
    display_name: string;
    total_points: number;
    rank: number;
  }>;
}

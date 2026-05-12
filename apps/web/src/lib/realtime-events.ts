import type { RoomPlayer, Round, SlotWinners, FinalScores, RoomSettings } from './room-types';

export const roomChannel = (roomId: string) => `room:${roomId}`;
export const gameChannel = (gameId: string) => `game:${gameId}`;

// Room channel events
export interface PlayerJoinedEvent {
  type: 'player_joined';
  player: RoomPlayer;
}
export interface PlayerLeftEvent {
  type: 'player_left';
  player_id: string;
}
export interface PlayerReadyEvent {
  type: 'player_ready';
  player_id: string;
  is_ready: boolean;
}
export interface SettingsUpdatedEvent {
  type: 'settings_updated';
  settings: RoomSettings;
}
export interface GameStartingEvent {
  type: 'game_starting';
  game_id: string;
}
export type RoomEvent =
  | PlayerJoinedEvent
  | PlayerLeftEvent
  | PlayerReadyEvent
  | SettingsUpdatedEvent
  | GameStartingEvent;

// Game channel events
export interface RoundStartEvent {
  type: 'round_start';
  round: Round;
  video_id: string;
  duration_sec: number;
  server_start_at_ms: number;
}
export interface SlotFilledEvent {
  type: 'slot_filled';
  round_id: string;
  slot: 'title' | 'artist';
  winners: SlotWinners[keyof SlotWinners];
}
export interface RoundEndEvent {
  type: 'round_end';
  round_id: string;
  song_title: string;
  song_artist: string;
  winners: SlotWinners;
}
export interface GameEndEvent {
  type: 'game_end';
  final_scores: FinalScores;
}
export type GameEvent = RoundStartEvent | SlotFilledEvent | RoundEndEvent | GameEndEvent;

export const REALTIME_EVENT_NAME = 'nomat'; // single event name; type is in payload

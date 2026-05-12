'use client';
import { useEffect, useState } from 'react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { roomChannel, REALTIME_EVENT_NAME, type RoomEvent } from '@/lib/realtime-events';
import type { Room, RoomPlayer, RoomStatus } from '@/lib/room-types';
import LobbyView from './LobbyView';
import GameView from './GameView';

interface Props {
  room: Room;
  initialPlayers: RoomPlayer[];
  me: RoomPlayer;
}

export default function RoomClient({ room: initialRoom, initialPlayers, me }: Props) {
  const [room, setRoom] = useState<Room>(initialRoom);
  const [players, setPlayers] = useState<RoomPlayer[]>(initialPlayers);
  const [gameId, setGameId] = useState<string | null>(null);

  useEffect(() => {
    const sb = getBrowserSupabase();
    const ch = sb.channel(roomChannel(room.id));
    ch.on('broadcast', { event: REALTIME_EVENT_NAME }, ({ payload }) => {
      const evt = payload as RoomEvent;
      switch (evt.type) {
        case 'player_joined':
          setPlayers((prev) => (prev.some((p) => p.id === evt.player.id) ? prev : [...prev, evt.player]));
          break;
        case 'player_left':
          setPlayers((prev) => prev.filter((p) => p.id !== evt.player_id));
          break;
        case 'player_ready':
          setPlayers((prev) => prev.map((p) => (p.id === evt.player_id ? { ...p, is_ready: evt.is_ready } : p)));
          break;
        case 'settings_updated':
          setRoom((prev) => ({ ...prev, settings: evt.settings }));
          break;
        case 'game_starting':
          setGameId(evt.game_id);
          setRoom((prev) => ({ ...prev, status: 'in_game' as RoomStatus }));
          break;
      }
    });
    ch.subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [room.id]);

  if (room.status === 'in_game' && gameId) {
    return <GameView room={room} players={players} me={me} gameId={gameId} />;
  }
  return <LobbyView room={room} players={players} me={me} onGameStarted={setGameId} />;
}

'use client';
import { useState } from 'react';
import type { Room, RoomPlayer } from '@/lib/room-types';

interface Props {
  room: Room;
  players: RoomPlayer[];
  me: RoomPlayer;
  onGameStarted: (gameId: string) => void;
}

export default function LobbyView({ room, players, me, onGameStarted }: Props) {
  const isHost = me.guest_session_id === room.host_guest_session;
  const [starting, setStarting] = useState(false);

  async function toggleReady() {
    await fetch(`/api/rooms/${room.code}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_ready: !me.is_ready }),
    });
  }

  async function startGame() {
    setStarting(true);
    const r = await fetch(`/api/rooms/${room.code}/start`, { method: 'POST' });
    if (r.ok) {
      const { game_id } = await r.json();
      onGameStarted(game_id);
    } else {
      setStarting(false);
    }
  }

  return (
    <main style={{ padding: 32, maxWidth: 900, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h1>로비</h1>
        <code style={{ fontSize: 32, letterSpacing: 4 }}>{room.code}</code>
      </header>
      <p style={{ color: '#888' }}>친구에게 코드를 알려주세요</p>

      <section style={{ marginTop: 24 }}>
        <h2>참가자 ({players.length})</h2>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {players.map((p) => (
            <li key={p.id} style={{ padding: 12, marginBottom: 8, background: '#1c1c1c', borderRadius: 8, display: 'flex', justifyContent: 'space-between' }}>
              <span>
                {p.display_name}
                {p.guest_session_id === room.host_guest_session && <span style={{ marginLeft: 8, color: '#fa7' }}>👑 호스트</span>}
              </span>
              <span>{p.is_ready ? '✅ Ready' : '⏳ Not ready'}</span>
            </li>
          ))}
        </ul>
      </section>

      <section style={{ marginTop: 24, display: 'flex', gap: 12 }}>
        {!isHost && (
          <button onClick={toggleReady} style={{ padding: '12px 24px', fontSize: 18 }}>
            {me.is_ready ? 'Ready 해제' : 'Ready'}
          </button>
        )}
        {isHost && (
          <button onClick={startGame} disabled={starting || players.length < 1} style={{ padding: '12px 24px', fontSize: 18, background: '#7af', color: '#000', fontWeight: 'bold' }}>
            {starting ? '시작 중…' : '게임 시작'}
          </button>
        )}
      </section>

      <section style={{ marginTop: 24, color: '#888', fontSize: 14 }}>
        <p>
          {room.settings.round_count}라운드 · {room.settings.max_duration_sec}초/라운드 ·
          오디오 {room.settings.audio_difficulty} · 곡 풀 {room.settings.song_difficulty} ·
          {room.settings.year_range[0]}~{room.settings.year_range[1]}
        </p>
      </section>
    </main>
  );
}

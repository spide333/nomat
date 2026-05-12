'use client';
import { useEffect, useState, useRef } from 'react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { gameChannel, REALTIME_EVENT_NAME, type GameEvent } from '@/lib/realtime-events';
import type { Room, RoomPlayer, Round, SlotWinners, FinalScores } from '@/lib/room-types';
import YoutubeHiddenPlayer from '@/components/YoutubeHiddenPlayer';

interface Props {
  room: Room;
  players: RoomPlayer[];
  me: RoomPlayer;
  gameId: string;
}

interface ActiveRound {
  round: Round;
  video_id: string;
  duration_sec: number;
  server_start_at_ms: number;
}

export default function GameView({ room, players, me, gameId }: Props) {
  const isHost = me.guest_session_id === room.host_guest_session;
  const [active, setActive] = useState<ActiveRound | null>(null);
  const [winners, setWinners] = useState<SlotWinners>({ title: [], artist: [] });
  const [revealed, setRevealed] = useState<{ title: string; artist: string } | null>(null);
  const [finalScores, setFinalScores] = useState<FinalScores | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [artistInput, setArtistInput] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);

  // Subscribe to game channel
  useEffect(() => {
    const sb = getBrowserSupabase();
    const ch = sb.channel(gameChannel(gameId));
    ch.on('broadcast', { event: REALTIME_EVENT_NAME }, ({ payload }) => {
      const evt = payload as GameEvent;
      switch (evt.type) {
        case 'round_start':
          setActive({
            round: evt.round,
            video_id: evt.video_id,
            duration_sec: evt.duration_sec,
            server_start_at_ms: evt.server_start_at_ms,
          });
          setWinners({ title: [], artist: [] });
          setRevealed(null);
          setTitleInput('');
          setArtistInput('');
          break;
        case 'slot_filled':
          setWinners((prev) => ({ ...prev, [evt.slot]: evt.winners }));
          break;
        case 'round_end':
          setRevealed({ title: evt.song_title, artist: evt.song_artist });
          setWinners(evt.winners);
          break;
        case 'game_end':
          setFinalScores(evt.final_scores);
          setActive(null);
          break;
      }
    });
    ch.subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [gameId]);

  // Tick elapsed time
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - active.server_start_at_ms) / 1000));
    }, 200);
    return () => clearInterval(t);
  }, [active]);

  // Host: trigger first round on mount, and trigger end at timeout
  useEffect(() => {
    if (!isHost) return;
    if (!active && !finalScores) {
      // Kick off first round
      fetch('/api/rounds/start-next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game_id: gameId }),
      });
    }
  }, [isHost, active, finalScores, gameId]);

  // Host: at timeout, end the round and immediately start next
  const endingRef = useRef(false);
  useEffect(() => {
    if (!isHost || !active) return;
    const dur = active.round.snippet_max_duration_sec * 1000;
    const t = setTimeout(async () => {
      if (endingRef.current) return;
      endingRef.current = true;
      try {
        await fetch(`/api/rounds/${active.round.id}/end`, { method: 'POST' });
        setTimeout(async () => {
          await fetch('/api/rounds/start-next', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ game_id: gameId }),
          });
          endingRef.current = false;
        }, 4000);
      } catch {
        endingRef.current = false;
      }
    }, Math.max(0, dur));
    return () => clearTimeout(t);
  }, [isHost, active, gameId]);

  async function submitTitle() {
    if (!active || !titleInput.trim()) return;
    const r = await fetch(`/api/rounds/${active.round.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_input: titleInput }),
    });
    if (r.ok) setTitleInput('');
  }
  async function submitArtist() {
    if (!active || !artistInput.trim()) return;
    const r = await fetch(`/api/rounds/${active.round.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_input: artistInput }),
    });
    if (r.ok) setArtistInput('');
  }

  if (finalScores) {
    return (
      <main style={{ padding: 32, maxWidth: 900, margin: '0 auto' }}>
        <h1>🏆 게임 종료</h1>
        <ol>
          {finalScores.rankings.map((r) => (
            <li key={r.room_player_id} style={{ padding: 12, fontSize: 24 }}>
              {r.rank}. {r.display_name} — {r.total_points.toFixed(1)}점
            </li>
          ))}
        </ol>
        <a href="/" style={{ marginTop: 32, display: 'inline-block', color: '#7af' }}>← 홈으로</a>
      </main>
    );
  }

  if (!active) {
    return (
      <main style={{ padding: 32 }}>
        <p>다음 라운드 준비 중…</p>
      </main>
    );
  }

  const titleClosed = winners.title.length >= 1;
  const artistClosed = winners.artist.length >= 1;

  return (
    <main style={{ padding: 32, maxWidth: 900, margin: '0 auto' }}>
      <YoutubeHiddenPlayer
        videoId={active.video_id}
        startSeconds={active.round.snippet_start_sec}
        maxDurationSec={active.round.snippet_max_duration_sec}
      />
      <header style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Round {active.round.round_index} / {room.settings.round_count}</span>
        <span>⏱ {elapsedSec}s / {active.round.snippet_max_duration_sec}s</span>
      </header>

      <div style={{ margin: '24px 0', textAlign: 'center', fontSize: 32 }}>🎵 재생중</div>

      <div style={{ display: 'flex', gap: 16, flexDirection: 'column' }}>
        <label>
          제목
          <input
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitTitle()}
            disabled={titleClosed}
            placeholder={titleClosed ? `✅ ${winners.title[0]?.display_name} (+${winners.title[0]?.points})` : '제목을 입력하세요'}
            style={{ display: 'block', width: '100%', padding: 12, fontSize: 20, marginTop: 4 }}
          />
        </label>
        <label>
          가수
          <input
            value={artistInput}
            onChange={(e) => setArtistInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitArtist()}
            disabled={artistClosed}
            placeholder={artistClosed ? `✅ ${winners.artist[0]?.display_name} (+${winners.artist[0]?.points})` : '가수를 입력하세요'}
            style={{ display: 'block', width: '100%', padding: 12, fontSize: 20, marginTop: 4 }}
          />
        </label>
      </div>

      {revealed && (
        <div style={{ marginTop: 24, padding: 16, background: '#1c1c1c', borderRadius: 8 }}>
          <strong>정답:</strong> {revealed.title} — {revealed.artist}
        </div>
      )}

      <div style={{ marginTop: 24, fontSize: 14, color: '#888' }}>
        참가자: {players.map((p) => p.display_name).join(' · ')}
      </div>
    </main>
  );
}

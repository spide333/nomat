import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { pickSnippetStart } from '@/lib/snippet-selector';
import { gameChannel, REALTIME_EVENT_NAME, type RoundStartEvent, type GameEndEvent } from '@/lib/realtime-events';
import { SONG_PERCENTILE_RANGE, type Round, type RoomSettings, type FinalScores } from '@/lib/room-types';

interface Body {
  game_id: string;
}

export async function POST(req: Request) {
  const { game_id } = (await req.json()) as Body;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  // Auth: host of the game's room?
  const { data: game } = await sb
    .from('games')
    .select('id,room_id,ended_at,room:rooms!inner(host_guest_session,settings,status)')
    .eq('id', game_id)
    .single<{ id: string; room_id: string; ended_at: string | null; room: { host_guest_session: string; settings: RoomSettings; status: string } }>();
  if (!game) return NextResponse.json({ error: 'game not found' }, { status: 404 });
  if (game.ended_at) return NextResponse.json({ error: 'game already ended' }, { status: 409 });
  if (game.room.host_guest_session !== guestId) return NextResponse.json({ error: 'not host' }, { status: 403 });

  const settings = game.room.settings;

  // Used song IDs in this game
  const { data: prior } = await sb.from('rounds').select('song_id,round_index').eq('game_id', game_id);
  const used = new Set((prior ?? []).map((r) => r.song_id));
  const roundIndex = (prior?.length ?? 0) + 1;

  // Check round budget
  if (roundIndex > settings.round_count) {
    await endGame(sb, game_id, game.room_id);
    return NextResponse.json({ game_ended: true });
  }

  // Pick a random eligible song.
  const [pctLo, pctHi] = SONG_PERCENTILE_RANGE[settings.song_difficulty];
  const { data: candidates, error: songErr } = await sb
    .from('songs')
    .select('id,title,artist,youtube_video_id,youtube_duration_sec,most_replayed_start_sec')
    .gte('year', settings.year_range[0])
    .lte('year', settings.year_range[1])
    .gte('popularity_percentile', pctLo)
    .lte('popularity_percentile', pctHi)
    .eq('disabled', false)
    .limit(200);
  if (songErr) return NextResponse.json({ error: songErr.message }, { status: 500 });

  const available = (candidates ?? []).filter((s) => !used.has(s.id));
  if (available.length === 0) {
    return NextResponse.json(
      { error: `no songs available for year_range=${settings.year_range.join('-')} pct=${pctLo}-${pctHi}` },
      { status: 500 },
    );
  }
  const song = available[Math.floor(Math.random() * available.length)]!;

  const start = pickSnippetStart(
    settings.audio_difficulty,
    { most_replayed: song.most_replayed_start_sec, duration: song.youtube_duration_sec },
  );

  const { data: round, error: roundErr } = await sb
    .from('rounds')
    .insert({
      game_id,
      round_index: roundIndex,
      song_id: song.id,
      snippet_start_sec: start,
      snippet_max_duration_sec: settings.max_duration_sec,
    })
    .select('*')
    .single<Round>();
  if (roundErr) return NextResponse.json({ error: roundErr.message }, { status: 500 });

  const evt: RoundStartEvent = {
    type: 'round_start',
    round,
    video_id: song.youtube_video_id,
    duration_sec: song.youtube_duration_sec,
    server_start_at_ms: Date.parse(round.started_at),
  };
  await sb
    .channel(gameChannel(game_id))
    .send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });

  return NextResponse.json({ round, video_id: song.youtube_video_id });
}

async function endGame(sb: ReturnType<typeof getServerSupabase>, gameId: string, roomId: string) {
  const final = await tallyManually(sb, gameId);

  await sb.from('games').update({ ended_at: new Date().toISOString(), final_scores: final }).eq('id', gameId);
  await sb.from('rooms').update({ status: 'lobby' }).eq('id', roomId);

  const evt: GameEndEvent = { type: 'game_end', final_scores: final };
  await sb.channel(gameChannel(gameId)).send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });
}

async function tallyManually(sb: ReturnType<typeof getServerSupabase>, gameId: string): Promise<FinalScores> {
  const { data: rounds } = await sb.from('rounds').select('id').eq('game_id', gameId);
  const roundIds = (rounds ?? []).map((r) => r.id);
  if (roundIds.length === 0) return { rankings: [] };

  const { data: answers } = await sb
    .from('round_answers')
    .select('room_player_id,points_awarded,room_players!inner(display_name)')
    .in('round_id', roundIds);

  const totals = new Map<string, { display_name: string; total_points: number }>();
  for (const a of answers ?? []) {
    const cur = totals.get(a.room_player_id) ?? {
      display_name: (a as unknown as { room_players: { display_name: string } }).room_players.display_name,
      total_points: 0,
    };
    cur.total_points += Number(a.points_awarded);
    totals.set(a.room_player_id, cur);
  }
  const rankings = Array.from(totals.entries())
    .map(([room_player_id, v]) => ({ room_player_id, display_name: v.display_name, total_points: v.total_points }))
    .sort((a, b) => b.total_points - a.total_points)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  return { rankings };
}

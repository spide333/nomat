import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { gameChannel, REALTIME_EVENT_NAME, type RoundEndEvent } from '@/lib/realtime-events';
import type { SlotWinners } from '@/lib/room-types';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: roundId } = await params;
  const sb = getServerSupabase();

  const { data: round } = await sb
    .from('rounds')
    .select('id,game_id,song_id,started_at,ended_at,snippet_max_duration_sec,slot_winners')
    .eq('id', roundId)
    .single();
  if (!round) return NextResponse.json({ error: 'round not found' }, { status: 404 });
  if (round.ended_at) return NextResponse.json({ ok: true, already_ended: true });

  const elapsedMs = Date.now() - Date.parse(round.started_at);
  if (elapsedMs < round.snippet_max_duration_sec * 1000) {
    return NextResponse.json({ error: 'not yet expired' }, { status: 409 });
  }

  await sb.from('rounds').update({ ended_at: new Date().toISOString() }).eq('id', roundId);

  const { data: song } = await sb.from('songs').select('title,artist').eq('id', round.song_id).single();

  const evt: RoundEndEvent = {
    type: 'round_end',
    round_id: roundId,
    song_title: song?.title ?? '',
    song_artist: song?.artist ?? '',
    winners: round.slot_winners as SlotWinners,
  };
  await sb.channel(gameChannel(round.game_id)).send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });

  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { matchSlot } from '@/lib/answer-matcher';
import { computeSlotPoints } from '@/lib/score-window';
import { gameChannel, REALTIME_EVENT_NAME, type SlotFilledEvent } from '@/lib/realtime-events';
import type { SlotWinners, AnswerSlot, RoomSettings, AnswerMode } from '@/lib/room-types';

interface Body {
  raw_input: string;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const now = new Date();
  const { id: roundId } = await params;
  const { raw_input } = (await req.json()) as Body;
  if (!raw_input || typeof raw_input !== 'string') {
    return NextResponse.json({ error: 'raw_input required' }, { status: 400 });
  }
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  // Load round + game + room settings + song
  const { data: round, error: roundErr } = await sb
    .from('rounds')
    .select('id,game_id,song_id,started_at,ended_at,snippet_max_duration_sec,slot_winners,games!inner(room_id,ended_at)')
    .eq('id', roundId)
    .single();
  if (roundErr || !round) return NextResponse.json({ error: 'round not found' }, { status: 404 });

  const games = (round as unknown as { games: { room_id: string; ended_at: string | null } }).games;
  if (games.ended_at) return NextResponse.json({ error: 'game ended' }, { status: 409 });
  if (round.ended_at) return NextResponse.json({ error: 'round ended' }, { status: 409 });

  const startMs = Date.parse(round.started_at);
  const elapsedMs = now.getTime() - startMs;
  if (elapsedMs > round.snippet_max_duration_sec * 1000) {
    return NextResponse.json({ error: 'round timed out' }, { status: 409 });
  }

  // Find player
  const { data: player } = await sb
    .from('room_players')
    .select('id,display_name')
    .eq('room_id', games.room_id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .single();
  if (!player) return NextResponse.json({ error: 'not in room' }, { status: 403 });

  // Load song matching data + settings
  const { data: song } = await sb
    .from('songs')
    .select('title,artist,title_normalized,artist_normalized,title_aliases,artist_aliases')
    .eq('id', round.song_id)
    .single();
  if (!song) return NextResponse.json({ error: 'song missing' }, { status: 500 });

  const { data: room } = await sb.from('rooms').select('settings').eq('id', games.room_id).single<{ settings: RoomSettings }>();
  const answerMode: AnswerMode = room?.settings.answer_mode ?? 'title_and_artist';
  const allowedSlots: Set<AnswerSlot> = (() => {
    if (answerMode === 'title_only') return new Set(['title'] as const);
    if (answerMode === 'artist_only') return new Set(['artist'] as const);
    return new Set(['title', 'artist'] as const);
  })();

  const m = matchSlot(raw_input, song);
  let matched = false;
  let pointsAwarded: 1.0 | 0.5 | 0 = 0;
  const slotForRecord: AnswerSlot | null = m.slot;

  if (m.slot && allowedSlots.has(m.slot)) {
    const winners = (round.slot_winners as SlotWinners)[m.slot];
    // Skip if same player already won this slot
    const already = winners.some((w) => w.room_player_id === player.id);
    if (!already) {
      const { points, accepted } = computeSlotPoints({
        existing_winners: winners.map((w) => ({ t_ms: w.t_ms, points: w.points })),
        now_ms: elapsedMs,
      });
      if (accepted && points > 0) {
        matched = true;
        pointsAwarded = points;
        // Update slot_winners atomically (read-modify-write; race tolerable for guest-only Phase 1)
        winners.push({
          room_player_id: player.id,
          display_name: player.display_name,
          points: points as 1.0 | 0.5,
          t_ms: elapsedMs,
        });
        const updatedSlotWinners = { ...(round.slot_winners as SlotWinners), [m.slot]: winners };
        await sb.from('rounds').update({ slot_winners: updatedSlotWinners }).eq('id', roundId);

        // Broadcast slot_filled
        const evt: SlotFilledEvent = { type: 'slot_filled', round_id: roundId, slot: m.slot, winners };
        await sb.channel(gameChannel(round.game_id)).send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });
      }
    }
  }

  // Record answer
  await sb.from('round_answers').insert({
    round_id: roundId,
    room_player_id: player.id,
    slot: slotForRecord ?? 'title',
    raw_input,
    matched,
    points_awarded: pointsAwarded,
  });

  return NextResponse.json({ matched, slot: m.slot, points: pointsAwarded });
}

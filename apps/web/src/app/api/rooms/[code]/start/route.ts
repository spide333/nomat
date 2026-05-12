import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { roomChannel, REALTIME_EVENT_NAME, type GameStartingEvent } from '@/lib/realtime-events';

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb
    .from('rooms')
    .select('id,host_guest_session,status')
    .eq('code', code)
    .single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });
  if (room.host_guest_session !== guestId) return NextResponse.json({ error: 'not host' }, { status: 403 });
  if (room.status !== 'lobby') return NextResponse.json({ error: 'not in lobby' }, { status: 409 });

  const { count } = await sb
    .from('room_players')
    .select('id', { count: 'exact', head: true })
    .eq('room_id', room.id)
    .is('left_at', null);
  if ((count ?? 0) < 1) return NextResponse.json({ error: 'no players' }, { status: 409 });

  const { data: game, error: gameErr } = await sb
    .from('games')
    .insert({ room_id: room.id })
    .select('id')
    .single();
  if (gameErr) return NextResponse.json({ error: gameErr.message }, { status: 500 });

  await sb.from('rooms').update({ status: 'in_game' }).eq('id', room.id);

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'game_starting', game_id: game!.id } satisfies GameStartingEvent,
    });

  return NextResponse.json({ game_id: game!.id });
}

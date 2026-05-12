import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { roomChannel, REALTIME_EVENT_NAME, type PlayerReadyEvent } from '@/lib/realtime-events';

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { is_ready } = (await req.json()) as { is_ready: boolean };
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb.from('rooms').select('id').eq('code', code).single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });

  const { data: player, error } = await sb
    .from('room_players')
    .update({ is_ready })
    .eq('room_id', room.id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .select('id,is_ready')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'player_ready', player_id: player.id, is_ready: player.is_ready } satisfies PlayerReadyEvent,
    });

  return NextResponse.json({ ok: true });
}

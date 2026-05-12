import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { roomChannel, REALTIME_EVENT_NAME, type PlayerLeftEvent } from '@/lib/realtime-events';

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb.from('rooms').select('id').eq('code', code).single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });

  const { data: player, error } = await sb
    .from('room_players')
    .update({ left_at: new Date().toISOString() })
    .eq('room_id', room.id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .select('id')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!player) return NextResponse.json({ ok: true });

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'player_left', player_id: player.id } satisfies PlayerLeftEvent,
    });

  return NextResponse.json({ ok: true });
}

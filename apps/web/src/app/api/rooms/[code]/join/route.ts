import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { isValidRoomCode } from '@/lib/room-code';
import { roomChannel, REALTIME_EVENT_NAME, type PlayerJoinedEvent } from '@/lib/realtime-events';

const MAX_PLAYERS_PER_ROOM = 12;

interface JoinBody {
  display_name: string;
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isValidRoomCode(code)) return NextResponse.json({ error: 'invalid code' }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as JoinBody;
  if (!body.display_name || body.display_name.length < 1 || body.display_name.length > 24) {
    return NextResponse.json({ error: 'display_name required (1-24 chars)' }, { status: 400 });
  }

  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  // Find room
  const { data: room, error: roomErr } = await sb
    .from('rooms')
    .select('id,status')
    .eq('code', code)
    .single();
  if (roomErr || !room) return NextResponse.json({ error: 'room not found' }, { status: 404 });
  if (room.status !== 'lobby') return NextResponse.json({ error: 'room not in lobby' }, { status: 409 });

  // If guest already in room, return existing player
  const { data: existing } = await sb
    .from('room_players')
    .select('id,display_name,is_ready,joined_at,user_id,guest_session_id')
    .eq('room_id', room.id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ room_id: room.id, player: existing });
  }

  // Count active players
  const { count } = await sb
    .from('room_players')
    .select('id', { count: 'exact', head: true })
    .eq('room_id', room.id)
    .is('left_at', null);
  if ((count ?? 0) >= MAX_PLAYERS_PER_ROOM) {
    return NextResponse.json({ error: 'room full' }, { status: 409 });
  }

  // Insert player
  const { data: player, error: insErr } = await sb
    .from('room_players')
    .insert({
      room_id: room.id,
      guest_session_id: guestId,
      display_name: body.display_name,
      is_ready: false,
    })
    .select('id,display_name,is_ready,joined_at,user_id,guest_session_id')
    .single();
  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

  // Broadcast
  const ch = sb.channel(roomChannel(room.id));
  await ch.send({
    type: 'broadcast',
    event: REALTIME_EVENT_NAME,
    payload: { type: 'player_joined', player } satisfies PlayerJoinedEvent,
  });

  return NextResponse.json({ room_id: room.id, player });
}

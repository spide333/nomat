import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { generateRoomCode } from '@/lib/room-code';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from '@/lib/room-types';

const MAX_CODE_RETRIES = 5;

interface CreateBody {
  display_name: string;
  settings?: Partial<RoomSettings>;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as CreateBody;
  if (!body.display_name || body.display_name.length < 1 || body.display_name.length > 24) {
    return NextResponse.json({ error: 'display_name required (1-24 chars)' }, { status: 400 });
  }

  const guestId = await ensureGuestSessionId();
  const settings = { ...DEFAULT_ROOM_SETTINGS, ...(body.settings ?? {}) };

  const sb = getServerSupabase();

  // Insert room with retry on code collision
  let code = '';
  let roomId = '';
  for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt++) {
    code = generateRoomCode();
    const { data, error } = await sb
      .from('rooms')
      .insert({
        code,
        host_guest_session: guestId,
        status: 'lobby',
        settings,
      })
      .select('id')
      .single();
    if (!error) {
      roomId = data!.id;
      break;
    }
    if (!error.message.includes('duplicate') && !error.message.includes('unique')) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }
  if (!roomId) return NextResponse.json({ error: 'failed to allocate code' }, { status: 500 });

  // Add host as first player
  const { error: playerErr } = await sb.from('room_players').insert({
    room_id: roomId,
    guest_session_id: guestId,
    display_name: body.display_name,
    is_ready: false,
  });
  if (playerErr) return NextResponse.json({ error: playerErr.message }, { status: 500 });

  return NextResponse.json({ code, room_id: roomId });
}

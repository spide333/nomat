import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from '@/lib/room-types';
import { roomChannel, REALTIME_EVENT_NAME, type SettingsUpdatedEvent } from '@/lib/realtime-events';

export async function PUT(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const patch = (await req.json()) as Partial<RoomSettings>;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb
    .from('rooms')
    .select('id,host_guest_session,settings,status')
    .eq('code', code)
    .single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });
  if (room.host_guest_session !== guestId) return NextResponse.json({ error: 'not host' }, { status: 403 });
  if (room.status !== 'lobby') return NextResponse.json({ error: 'cannot change in game' }, { status: 409 });

  const merged: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...(room.settings as RoomSettings), ...patch };
  if (merged.round_count < 5 || merged.round_count > 25) {
    return NextResponse.json({ error: 'round_count must be 5-25' }, { status: 400 });
  }
  if (merged.max_duration_sec < 10 || merged.max_duration_sec > 60) {
    return NextResponse.json({ error: 'max_duration_sec must be 10-60' }, { status: 400 });
  }
  const validAudio: ReadonlyArray<string> = ['start', 'easy', 'normal', 'hard', 'random'];
  const validSong: ReadonlyArray<string> = ['easy', 'normal', 'hard', 'very_hard'];
  if (!validAudio.includes(merged.audio_difficulty)) {
    return NextResponse.json({ error: 'invalid audio_difficulty' }, { status: 400 });
  }
  if (!validSong.includes(merged.song_difficulty)) {
    return NextResponse.json({ error: 'invalid song_difficulty' }, { status: 400 });
  }

  const { error } = await sb.from('rooms').update({ settings: merged }).eq('id', room.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'settings_updated', settings: merged } satisfies SettingsUpdatedEvent,
    });

  return NextResponse.json({ settings: merged });
}

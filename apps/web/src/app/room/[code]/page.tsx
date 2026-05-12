import { notFound } from 'next/navigation';
import { getServerSupabase } from '@/lib/supabase-server';
import { getGuestSessionId } from '@/lib/guest-session';
import { isValidRoomCode } from '@/lib/room-code';
import RoomClient from './RoomClient';
import type { Room, RoomPlayer } from '@/lib/room-types';

export const dynamic = 'force-dynamic';

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isValidRoomCode(code)) notFound();

  const sb = getServerSupabase();
  const { data: room } = await sb
    .from('rooms')
    .select('id,code,host_id,host_guest_session,type,status,settings,created_at')
    .eq('code', code)
    .single<Room>();
  if (!room) notFound();

  const { data: players } = await sb
    .from('room_players')
    .select('id,user_id,guest_session_id,display_name,is_ready,joined_at')
    .eq('room_id', room.id)
    .is('left_at', null)
    .order('joined_at', { ascending: true });

  const myGuestSession = await getGuestSessionId();
  const me = players?.find((p) => p.guest_session_id === myGuestSession) ?? null;

  // If user hasn't joined yet, redirect to join page
  if (!me) {
    return (
      <main style={{ padding: 32 }}>
        <h1>방 {code}</h1>
        <p>이 방에 아직 참가하지 않았습니다.</p>
        <a href={`/play/join`}>입장하러 가기</a>
      </main>
    );
  }

  return <RoomClient room={room} initialPlayers={(players ?? []) as RoomPlayer[]} me={me as RoomPlayer} />;
}

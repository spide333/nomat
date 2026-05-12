'use client';
import type { Room, RoomPlayer } from '@/lib/room-types';
interface Props { room: Room; players: RoomPlayer[]; me: RoomPlayer; gameId: string; }
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function GameView(_props: Props) {
  return <main style={{ padding: 32 }}><p>Game starting — GameView implementation pending (Task 25).</p></main>;
}

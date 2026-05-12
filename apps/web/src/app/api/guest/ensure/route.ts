import { NextResponse } from 'next/server';
import { ensureGuestSessionId } from '@/lib/guest-session';

export async function POST() {
  const id = await ensureGuestSessionId();
  return NextResponse.json({ guest_session_id: id });
}

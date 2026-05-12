import { cookies } from 'next/headers';

const COOKIE_NAME = 'guest_session_id';
const ONE_YEAR_SEC = 60 * 60 * 24 * 365;

/** Read the existing guest_session_id, or null if not set. Server-only. */
export async function getGuestSessionId(): Promise<string | null> {
  const store = await cookies();
  return store.get(COOKIE_NAME)?.value ?? null;
}

/** Ensure a guest_session_id cookie exists. Returns the id (existing or newly created). */
export async function ensureGuestSessionId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(COOKIE_NAME)?.value;
  if (existing) return existing;
  const id = crypto.randomUUID();
  store.set(COOKIE_NAME, id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: ONE_YEAR_SEC,
    secure: process.env.NODE_ENV === 'production',
  });
  return id;
}

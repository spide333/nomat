'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CreatePage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    try {
      const r = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: displayName }),
      });
      if (!r.ok) {
        const { error } = await r.json();
        throw new Error(error ?? 'failed');
      }
      const { code } = await r.json();
      router.push(`/room/${code}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  return (
    <main style={{ padding: 32, maxWidth: 480, margin: '0 auto' }}>
      <h1>방 만들기</h1>
      <form onSubmit={onSubmit}>
        <label style={{ display: 'block', marginBottom: 16 }}>
          닉네임
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={24}
            required
            autoFocus
            style={{ display: 'block', width: '100%', padding: 12, marginTop: 4, fontSize: 18 }}
          />
        </label>
        <button type="submit" disabled={submitting || !displayName.trim()} style={{ padding: '12px 24px', fontSize: 18 }}>
          {submitting ? '만드는 중…' : '방 만들기'}
        </button>
      </form>
      {err && <p style={{ color: 'tomato' }}>{err}</p>}
    </main>
  );
}

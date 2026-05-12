'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function JoinPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    try {
      const r = await fetch(`/api/rooms/${code.toUpperCase()}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: displayName }),
      });
      if (!r.ok) {
        const { error } = await r.json();
        throw new Error(error ?? 'failed');
      }
      router.push(`/room/${code.toUpperCase()}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  return (
    <main style={{ padding: 32, maxWidth: 480, margin: '0 auto' }}>
      <h1>방 코드로 입장</h1>
      <form onSubmit={onSubmit}>
        <label style={{ display: 'block', marginBottom: 16 }}>
          방 코드 (6자리)
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
            maxLength={6}
            required
            autoFocus
            style={{ display: 'block', width: '100%', padding: 12, marginTop: 4, fontSize: 24, letterSpacing: 4, textAlign: 'center', fontFamily: 'monospace' }}
          />
        </label>
        <label style={{ display: 'block', marginBottom: 16 }}>
          닉네임
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={24}
            required
            style={{ display: 'block', width: '100%', padding: 12, marginTop: 4, fontSize: 18 }}
          />
        </label>
        <button type="submit" disabled={submitting || code.length !== 6 || !displayName.trim()} style={{ padding: '12px 24px', fontSize: 18 }}>
          {submitting ? '입장 중…' : '입장하기'}
        </button>
      </form>
      {err && <p style={{ color: 'tomato' }}>{err}</p>}
    </main>
  );
}

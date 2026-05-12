import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ padding: 32, maxWidth: 720, margin: '0 auto' }}>
      <h1 style={{ fontSize: 48 }}>nomat 🎵</h1>
      <p style={{ fontSize: 20, marginBottom: 32 }}>한국 노래 맞히기 게임</p>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <Link href="/play/create" style={btn}>방 만들기</Link>
        <Link href="/play/join" style={btn}>코드로 입장</Link>
      </div>
      <p style={{ marginTop: 48, color: '#888' }}>Phase 1 MVP: 비공개 방, 게스트 플레이.</p>
      <p style={{ color: '#888' }}><Link href="/admin/songs" style={{ color: '#7af' }}>곡 DB 검수</Link></p>
    </main>
  );
}

const btn: React.CSSProperties = {
  display: 'inline-block',
  padding: '16px 32px',
  background: '#7af',
  color: '#000',
  textDecoration: 'none',
  borderRadius: 8,
  fontWeight: 'bold',
  fontSize: 18,
};

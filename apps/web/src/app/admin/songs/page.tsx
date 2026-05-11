import { getServerSupabase } from '@/lib/supabase-server';
import { setDisabled } from './actions';

export const dynamic = 'force-dynamic';

interface SongRow {
  id: string;
  title: string;
  artist: string;
  year: number;
  youtube_video_id: string;
  most_replayed_start_sec: number | null;
  extra_quizzes: unknown[];
  disabled: boolean;
  source_data: { match_score?: number };
}

export default async function AdminSongs() {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from('songs')
    .select('id,title,artist,year,youtube_video_id,most_replayed_start_sec,extra_quizzes,disabled,source_data')
    .order('year', { ascending: false })
    .limit(200);
  if (error) return <pre>{error.message}</pre>;
  const rows = (data ?? []) as SongRow[];

  return (
    <main style={{ padding: 24 }}>
      <h1>Songs (latest 200)</h1>
      <p>Flag entries that look wrong by disabling them. Disabled songs won't be served by the game.</p>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th align="left">Year</th>
            <th align="left">Title</th>
            <th align="left">Artist</th>
            <th align="left">Video</th>
            <th align="left">Score</th>
            <th align="left">MR?</th>
            <th align="left">Quiz?</th>
            <th align="left">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ borderTop: '1px solid #333', opacity: r.disabled ? 0.4 : 1 }}>
              <td>{r.year}</td>
              <td>{r.title}</td>
              <td>{r.artist}</td>
              <td>
                <a href={`https://youtu.be/${r.youtube_video_id}`} target="_blank" rel="noreferrer" style={{ color: '#7af' }}>
                  {r.youtube_video_id}
                </a>
              </td>
              <td>{r.source_data?.match_score ?? '-'}</td>
              <td>{r.most_replayed_start_sec != null ? '✓' : '—'}</td>
              <td>{r.extra_quizzes.length > 0 ? '✓' : '—'}</td>
              <td>
                <form action={async () => { 'use server'; await setDisabled(r.id, !r.disabled); }}>
                  <button type="submit">{r.disabled ? 'Re-enable' : 'Disable'}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

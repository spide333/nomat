import { config as loadDotenv } from 'dotenv';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
loadDotenv({ path: join(__dirname, '..', '..', '.env.local') });

import { loadCheckpoint } from './lib/checkpoint.js';
import { getSupabaseAdmin } from './lib/supabase-admin.js';
import { normalizeForMatch } from '@nomat/shared';
import type { SeedSong, YoutubeMatch, MostReplayed, ExtraQuiz } from '@nomat/shared';

const DATA_DIR = join(__dirname, 'data', 'raw');

interface Stage6Entry {
  seed: SeedSong;
  match: YoutubeMatch | null;
  most_replayed: MostReplayed | null;
  title_aliases: string[];
  artist_aliases: string[];
  extra_quizzes: ExtraQuiz[];
}

async function main() {
  const stage6 = loadCheckpoint<{ entries: Stage6Entry[] }>(DATA_DIR, 'stage-6');
  if (!stage6) throw new Error('Stage 6 checkpoint missing.');

  const mappedRows = stage6.entries
    .filter((e) => e.match) // drop songs without a YouTube match
    .map((e) => ({
      title: e.seed.title,
      artist: e.seed.artist,
      title_normalized: normalizeForMatch(e.seed.title),
      artist_normalized: normalizeForMatch(e.seed.artist),
      title_aliases: e.title_aliases,
      artist_aliases: e.artist_aliases,
      year: e.seed.year,
      youtube_video_id: e.match!.video_id,
      youtube_duration_sec: e.match!.duration_sec,
      most_replayed_start_sec: e.most_replayed?.start_sec ?? null,
      most_replayed_end_sec: e.most_replayed?.end_sec ?? null,
      extra_quizzes: e.extra_quizzes,
      popularity_rank: e.seed.source_rank ?? null,
      source_data: { source: 'melon', seed_year: e.seed.year, match_score: e.match!.match_score },
    }));

  // Dedupe by youtube_video_id: two different (title, artist) seeds can map to
  // the same official YouTube video (e.g., "잔소리" and "잔소리 (With 2AM 슬옹)").
  // Keep the first occurrence (earliest year wins on ties since stage-2 already
  // ordered earliest-first).
  const seenVids = new Set<string>();
  const rows: typeof mappedRows = [];
  let dropped = 0;
  for (const r of mappedRows) {
    if (seenVids.has(r.youtube_video_id)) {
      dropped++;
      continue;
    }
    seenVids.add(r.youtube_video_id);
    rows.push(r);
  }
  if (dropped > 0) {
    console.log(`[stage-7] deduped ${dropped} rows with duplicate youtube_video_id`);
  }

  console.log(`[stage-7] uploading ${rows.length} rows...`);
  const supabase = getSupabaseAdmin();

  // Batch upsert by youtube_video_id (unique).
  const BATCH = 100;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const { error } = await supabase
      .from('songs')
      .upsert(slice, { onConflict: 'youtube_video_id' });
    if (error) {
      console.error(`[stage-7] batch ${i} failed:`, error);
      throw error;
    }
    console.log(`[stage-7] uploaded ${Math.min(i + BATCH, rows.length)}/${rows.length}`);
  }
  console.log('[stage-7] DONE.');
}

main().catch((err) => {
  console.error('[stage-7] FAILED:', err);
  process.exit(1);
});

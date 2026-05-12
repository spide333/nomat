import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { searchYoutubeForSong } from './lib/youtube.js';
import type { SeedSong, YoutubeMatch } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Load .env.local from the monorepo root (two levels up from scripts/db-build)
loadDotenv({ path: join(__dirname, '..', '..', '.env.local') });
const DATA_DIR = join(__dirname, 'data', 'raw');

interface Stage3Entry {
  seed: SeedSong;
  match: YoutubeMatch | null;
  review_reason?: string;
}

async function main() {
  const stage2 = loadCheckpoint<{ songs: SeedSong[] }>(DATA_DIR, 'stage-2');
  if (!stage2) throw new Error('Stage 2 checkpoint missing.');

  const prev = loadCheckpoint<{ entries: Stage3Entry[] }>(DATA_DIR, 'stage-3');
  const done = new Set(prev?.entries.map((e) => `${e.seed.title}|${e.seed.artist}|${e.seed.year}`) ?? []);
  const entries: Stage3Entry[] = prev?.entries ?? [];

  let processed = 0;
  for (const seed of stage2.songs) {
    const key = `${seed.title}|${seed.artist}|${seed.year}`;
    if (done.has(key)) continue;
    try {
      const { pick } = await searchYoutubeForSong({ title: seed.title, artist: seed.artist });
      const entry: Stage3Entry = pick
        ? { seed, match: pick }
        : { seed, match: null, review_reason: 'no_match_above_threshold' };
      entries.push(entry);
      processed++;
      if (processed % 25 === 0) {
        saveCheckpoint(DATA_DIR, 'stage-3', { entries });
        console.log(`[stage-3] saved checkpoint @ ${entries.length} entries`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota =
        msg.includes('quotaExceeded') ||
        msg.includes('exceeded your') ||
        msg.toLowerCase().includes('quota');
      console.error(`[stage-3] error on ${key}: ${msg}`);
      if (isQuota) {
        console.error('[stage-3] quota exceeded; saving and exiting. Rerun tomorrow.');
        saveCheckpoint(DATA_DIR, 'stage-3', { entries });
        return;
      }
      entries.push({ seed, match: null, review_reason: `error:${msg.slice(0, 80)}` });
    }
    // 200 ms polite delay (quota is the binding constraint, not RPS)
    await new Promise((r) => setTimeout(r, 200));
  }
  saveCheckpoint(DATA_DIR, 'stage-3', { entries });
  const matched = entries.filter((e) => e.match).length;
  console.log(`[stage-3] DONE. ${matched}/${entries.length} matched.`);
}

main().catch((err) => {
  console.error('[stage-3] FAILED:', err);
  process.exit(1);
});

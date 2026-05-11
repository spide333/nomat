import { config as loadDotenv } from 'dotenv';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
loadDotenv({ path: join(__dirname, '..', '..', '.env.local') });

import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { fetchVideoInitialData, findHeatMarkers, launchPwBrowser, pickHottestSegment } from './lib/most-replayed.js';
import type { SeedSong, YoutubeMatch, MostReplayed } from '@nomat/shared';

const DATA_DIR = join(__dirname, 'data', 'raw');

interface Stage3Entry {
  seed: SeedSong;
  match: YoutubeMatch | null;
}
interface Stage4Entry extends Stage3Entry {
  most_replayed: MostReplayed | null;
}

async function main() {
  const stage3 = loadCheckpoint<{ entries: Stage3Entry[] }>(DATA_DIR, 'stage-3');
  if (!stage3) throw new Error('Stage 3 checkpoint missing.');

  const prev = loadCheckpoint<{ entries: Stage4Entry[] }>(DATA_DIR, 'stage-4');
  const done = new Set((prev?.entries.map((e) => e.match?.video_id).filter(Boolean) ?? []) as string[]);
  const entries: Stage4Entry[] = prev?.entries ?? [];

  const { browser, ctx } = await launchPwBrowser();
  try {
    for (const e of stage3.entries) {
      if (!e.match) {
        entries.push({ ...e, most_replayed: null });
        continue;
      }
      if (done.has(e.match.video_id)) continue;
      const data = await fetchVideoInitialData(ctx, e.match.video_id);
      const markers = data ? findHeatMarkers(data) : null;
      const mr = markers ? pickHottestSegment(markers) : null;
      entries.push({ ...e, most_replayed: mr });
      if (entries.length % 25 === 0) {
        saveCheckpoint(DATA_DIR, 'stage-4', { entries });
        console.log(`[stage-4] checkpoint @ ${entries.length}`);
      }
      // 5–10s random sleep to avoid detection
      await new Promise((r) => setTimeout(r, 5000 + Math.random() * 5000));
    }
  } finally {
    await browser.close();
  }
  saveCheckpoint(DATA_DIR, 'stage-4', { entries });
  const withMR = entries.filter((e) => e.most_replayed).length;
  console.log(`[stage-4] DONE. ${withMR}/${entries.length} with most-replayed data.`);
}

main().catch((err) => {
  console.error('[stage-4] FAILED:', err);
  process.exit(1);
});

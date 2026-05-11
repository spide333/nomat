import 'dotenv/config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { dedupeSongs } from './lib/dedupe.js';
import type { SeedSong } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, 'data', 'raw');

async function main() {
  const stage1 = loadCheckpoint<{ songs: SeedSong[] }>(DATA_DIR, 'stage-1');
  if (!stage1) throw new Error('Stage 1 checkpoint not found. Run 01-fetch-chart-data.ts first.');
  console.log(`[stage-2] input: ${stage1.songs.length} entries`);
  const deduped = dedupeSongs(stage1.songs);
  console.log(`[stage-2] after dedupe: ${deduped.length} entries`);
  saveCheckpoint(DATA_DIR, 'stage-2', { songs: deduped });
}

main().catch((err) => {
  console.error('[stage-2] FAILED:', err);
  process.exit(1);
});

import { config as loadDotenv } from 'dotenv';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
loadDotenv({ path: join(__dirname, '..', '..', '.env.local') });

import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { generateAliasesViaClaude } from './lib/claude.js';
import { filterAliases } from './lib/alias-rules.js';
import type { SeedSong, YoutubeMatch, MostReplayed } from '@nomat/shared';

const DATA_DIR = join(__dirname, 'data', 'raw');

interface Stage4Entry {
  seed: SeedSong;
  match: YoutubeMatch | null;
  most_replayed: MostReplayed | null;
}
interface Stage5Entry extends Stage4Entry {
  title_aliases: string[];
  artist_aliases: string[];
}

function keyOf(e: { seed: SeedSong }) {
  return `${e.seed.title}|${e.seed.artist}|${e.seed.year}`;
}

async function main() {
  const stage4 = loadCheckpoint<{ entries: Stage4Entry[] }>(DATA_DIR, 'stage-4');
  if (!stage4) throw new Error('Stage 4 checkpoint missing.');
  const prev = loadCheckpoint<{ entries: Stage5Entry[] }>(DATA_DIR, 'stage-5');
  const doneKeys = new Set(prev?.entries.map(keyOf) ?? []);
  const entries: Stage5Entry[] = prev?.entries ?? [];

  let processed = 0;
  for (const e of stage4.entries) {
    const key = keyOf(e);
    if (doneKeys.has(key)) continue;
    try {
      const result = await generateAliasesViaClaude(e.seed);
      const titleAliases = filterAliases(result.title_aliases, { canonical: e.seed.title });
      const artistAliases = filterAliases(result.artist_aliases, {
        canonical: e.seed.artist,
        officialShortForms: result.artist_official_short_forms,
      });
      entries.push({ ...e, title_aliases: titleAliases, artist_aliases: artistAliases });
    } catch (err) {
      console.error(`[stage-5] error on ${key}:`, err);
      entries.push({ ...e, title_aliases: [], artist_aliases: [] });
    }
    processed++;
    if (processed % 50 === 0) {
      saveCheckpoint(DATA_DIR, 'stage-5', { entries });
      console.log(`[stage-5] checkpoint @ ${entries.length}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  saveCheckpoint(DATA_DIR, 'stage-5', { entries });
  console.log(`[stage-5] DONE. ${entries.length} entries.`);
}

main().catch((err) => {
  console.error('[stage-5] FAILED:', err);
  process.exit(1);
});

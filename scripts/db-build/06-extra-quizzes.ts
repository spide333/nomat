import { config as loadDotenv } from 'dotenv';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
loadDotenv({ path: join(__dirname, '..', '..', '.env.local') });

import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { buildQuizzesForSong } from './lib/extra-quiz.js';
import type { SeedSong, YoutubeMatch, MostReplayed, ExtraQuiz } from '@nomat/shared';

const DATA_DIR = join(__dirname, 'data', 'raw');

interface Stage5Entry {
  seed: SeedSong;
  match: YoutubeMatch | null;
  most_replayed: MostReplayed | null;
  title_aliases: string[];
  artist_aliases: string[];
}
interface Stage6Entry extends Stage5Entry {
  extra_quizzes: ExtraQuiz[];
}

function keyOf(e: { seed: SeedSong }) {
  return `${e.seed.title}|${e.seed.artist}|${e.seed.year}`;
}

async function main() {
  const stage5 = loadCheckpoint<{ entries: Stage5Entry[] }>(DATA_DIR, 'stage-5');
  if (!stage5) throw new Error('Stage 5 checkpoint missing.');
  const prev = loadCheckpoint<{ entries: Stage6Entry[] }>(DATA_DIR, 'stage-6');
  const doneKeys = new Set(prev?.entries.map(keyOf) ?? []);
  const entries: Stage6Entry[] = prev?.entries ?? [];

  const corpus = stage5.entries.map((e) => e.seed);

  let processed = 0;
  for (const e of stage5.entries) {
    const k = keyOf(e);
    if (doneKeys.has(k)) continue;
    try {
      const quizzes = await buildQuizzesForSong(e.seed, corpus);
      entries.push({ ...e, extra_quizzes: quizzes });
    } catch (err) {
      console.error(`[stage-6] error on ${k}:`, err);
      entries.push({ ...e, extra_quizzes: [] });
    }
    processed++;
    if (processed % 50 === 0) {
      saveCheckpoint(DATA_DIR, 'stage-6', { entries });
      console.log(`[stage-6] checkpoint @ ${entries.length}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  saveCheckpoint(DATA_DIR, 'stage-6', { entries });
  const withQuiz = entries.filter((e) => e.extra_quizzes.length > 0).length;
  console.log(`[stage-6] DONE. ${withQuiz}/${entries.length} have a quiz.`);
}

main().catch((err) => {
  console.error('[stage-6] FAILED:', err);
  process.exit(1);
});

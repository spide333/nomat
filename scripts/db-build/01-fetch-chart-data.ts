import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveCheckpoint } from './lib/checkpoint.js';
import { fetchMelonYearlyChart, parseMelonYearlyChart } from './lib/melon.js';
import type { SeedSong } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, 'data', 'raw');
const YEAR_START = 2010;
const YEAR_END = 2019;

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });
  const all: SeedSong[] = [];
  for (let year = YEAR_START; year <= YEAR_END; year++) {
    console.log(`[stage-1] fetching Melon yearly chart ${year}...`);
    const html = await fetchMelonYearlyChart(year);
    // Save raw HTML for traceability.
    writeFileSync(join(DATA_DIR, `melon-${year}.html`), html, 'utf8');
    const songs = parseMelonYearlyChart(html, year).slice(0, 100); // top 100
    console.log(`[stage-1] year ${year}: ${songs.length} songs parsed`);
    all.push(...songs);
    // Be polite.
    await new Promise((r) => setTimeout(r, 1500));
  }
  saveCheckpoint(DATA_DIR, 'stage-1', { songs: all, fetched_at: new Date().toISOString() });
  console.log(`[stage-1] DONE. total = ${all.length} entries.`);
}

main().catch((err) => {
  console.error('[stage-1] FAILED:', err);
  process.exit(1);
});

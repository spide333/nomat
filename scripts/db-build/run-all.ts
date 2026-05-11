import { spawnSync } from 'node:child_process';

const STAGES = [
  '01-fetch-chart-data.ts',
  '02-merge-and-dedupe.ts',
  '03-youtube-search.ts',
  '04-most-replayed.ts',
  '05-aliases.ts',
  '06-extra-quizzes.ts',
];

for (const s of STAGES) {
  console.log(`\n=== Running ${s} ===`);
  const result = spawnSync('pnpm', ['tsx', s], { stdio: 'inherit', shell: true });
  if (result.status !== 0) {
    console.error(`${s} exited with code ${result.status}. Stopping.`);
    process.exit(result.status ?? 1);
  }
}
console.log('\n=== All stages complete. Run stage:7 manually to upload after admin review. ===');

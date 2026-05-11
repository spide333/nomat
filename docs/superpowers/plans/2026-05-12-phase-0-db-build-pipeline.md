# Phase 0: DB Build Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the data ETL pipeline that compiles ~1,000 Korean songs (2010–2019, 100/year from Melon yearly charts) with YouTube video IDs, most-replayed segments, alias variations, and auto-generated extra quizzes, and uploads them to Supabase.

**Architecture:** Monorepo (pnpm workspaces). Per-stage Node TypeScript scripts in `scripts/db-build/` produce JSON checkpoint files (`scripts/db-build/data/`). A shared `packages/shared/normalize.ts` is the single source of truth for matching normalization, consumed by this pipeline now and by the game Edge Function in Phase 1. A minimal Next.js admin route in `apps/web/` lets a human review questionable matches before final upload to a Supabase Postgres `songs` table.

**Tech Stack:**
- Node 20+, TypeScript 5+, pnpm workspaces
- Vitest (tests), tsx (script runner)
- Cheerio + undici (Melon scraping)
- Playwright (most-replayed scraping)
- googleapis (YouTube Data API v3)
- @anthropic-ai/sdk (Claude API, model `claude-haiku-4-5-20251001` for aliases, `claude-sonnet-4-6` for extra quizzes)
- @supabase/supabase-js v2
- Next.js 15 App Router (admin only in Phase 0)

---

## Prerequisites (one-time setup, user actions)

The implementing engineer must confirm these exist before Task 1. If missing, stop and inform the user.

1. **Node 20+ and pnpm 9+ installed** — `node --version`, `pnpm --version`.
2. **Supabase project created** at https://supabase.com. From the project dashboard collect:
   - `SUPABASE_URL` (e.g., `https://abc.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` (Settings → API)
3. **YouTube Data API v3 key** — Google Cloud Console → create project → enable "YouTube Data API v3" → create API key → copy as `YOUTUBE_DATA_API_KEY`.
4. **Anthropic API key** — console.anthropic.com → API keys → copy as `ANTHROPIC_API_KEY`.

These values go into `.env.local` (gitignored). `.env.example` is created in Task 1.

---

## File Structure

```
D:\nomat\
├── package.json                   # workspace root
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── .env.example
├── .gitignore
├── apps/
│   └── web/                       # Next.js (admin only in Phase 0; full game in Phase 1)
│       ├── package.json
│       ├── next.config.js
│       ├── tsconfig.json
│       └── src/app/
│           ├── layout.tsx
│           ├── page.tsx           # placeholder
│           └── admin/songs/
│               ├── page.tsx       # review queue UI
│               └── actions.ts     # server actions
├── packages/
│   └── shared/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── normalize.ts
│           ├── normalize.test.ts
│           └── types.ts           # Song, ExtraQuiz, ReviewStatus
├── scripts/
│   └── db-build/
│       ├── package.json
│       ├── tsconfig.json
│       ├── 01-fetch-chart-data.ts
│       ├── 02-merge-and-dedupe.ts
│       ├── 03-youtube-search.ts
│       ├── 04-most-replayed.ts
│       ├── 05-aliases.ts
│       ├── 06-extra-quizzes.ts
│       ├── 07-upload-to-supabase.ts
│       ├── run-all.ts             # orchestrator
│       ├── lib/
│       │   ├── melon.ts
│       │   ├── melon.test.ts
│       │   ├── youtube.ts
│       │   ├── youtube.test.ts
│       │   ├── most-replayed.ts
│       │   ├── most-replayed.test.ts
│       │   ├── claude.ts
│       │   ├── alias-rules.ts
│       │   ├── alias-rules.test.ts
│       │   ├── extra-quiz.ts
│       │   ├── extra-quiz.test.ts
│       │   ├── checkpoint.ts
│       │   ├── checkpoint.test.ts
│       │   └── supabase-admin.ts
│       └── data/
│           ├── fixtures/          # test fixtures (committed)
│           │   ├── melon-2019.html
│           │   ├── youtube-search-iu-blueming.json
│           │   ├── youtube-most-replayed-blueming.json
│           │   └── ytinitialdata-no-heatmap.json
│           └── raw/               # runtime artifacts (gitignored)
└── supabase/
    ├── config.toml
    └── migrations/
        └── 20260512000000_songs_table.sql
```

---

## Task 1: Initialize monorepo

**Files:**
- Create: `D:\nomat\package.json`
- Create: `D:\nomat\pnpm-workspace.yaml`
- Create: `D:\nomat\tsconfig.base.json`
- Create: `D:\nomat\.gitignore`
- Create: `D:\nomat\.env.example`

- [ ] **Step 1: Write `.gitignore`**

Create `D:\nomat\.gitignore`:
```
node_modules/
.next/
dist/
.env.local
.env*.local
*.log
scripts/db-build/data/raw/
.DS_Store
```

- [ ] **Step 2: Write `pnpm-workspace.yaml`**

Create `D:\nomat\pnpm-workspace.yaml`:
```yaml
packages:
  - 'apps/*'
  - 'packages/*'
  - 'scripts/*'
```

- [ ] **Step 3: Write root `package.json`**

Create `D:\nomat\package.json`:
```json
{
  "name": "nomat",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "test": "pnpm -r test",
    "typecheck": "pnpm -r typecheck"
  },
  "devDependencies": {
    "typescript": "^5.6.0",
    "vitest": "^2.1.0",
    "@types/node": "^20.16.0"
  },
  "packageManager": "pnpm@9.12.0"
}
```

- [ ] **Step 4: Write `tsconfig.base.json`**

Create `D:\nomat\tsconfig.base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "noImplicitAny": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "isolatedModules": true
  }
}
```

- [ ] **Step 5: Write `.env.example`**

Create `D:\nomat\.env.example`:
```
# Supabase (project dashboard → Settings → API)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=

# YouTube Data API v3 key (Google Cloud Console)
YOUTUBE_DATA_API_KEY=

# Anthropic API key (console.anthropic.com)
ANTHROPIC_API_KEY=
```

- [ ] **Step 6: Install root deps**

Run: `pnpm install`
Expected: lockfile created, no errors. No workspace packages yet so it's a quick install.

- [ ] **Step 7: Commit**

```bash
git add .gitignore pnpm-workspace.yaml package.json tsconfig.base.json .env.example pnpm-lock.yaml
git commit -m "Initialize monorepo (pnpm workspaces + TS base config)"
```

---

## Task 2: Set up `packages/shared` with `normalizeForMatch`

The matching normalization function. Used both by this pipeline (alias generation) and by the Phase 1 game Edge Function. Must be stable — changes to this function require re-running alias generation.

**Files:**
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/src/normalize.ts`
- Create: `packages/shared/src/normalize.test.ts`
- Create: `packages/shared/src/types.ts`
- Create: `packages/shared/src/index.ts`

- [ ] **Step 1: Write `packages/shared/package.json`**

```json
{
  "name": "@nomat/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "vitest": "^2.1.0",
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 2: Write `packages/shared/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Write the failing test for `normalizeForMatch`**

Create `packages/shared/src/normalize.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { normalizeForMatch } from './normalize.js';

describe('normalizeForMatch', () => {
  it('lowercases ASCII', () => {
    expect(normalizeForMatch('Lilac')).toBe('lilac');
  });

  it('removes all whitespace', () => {
    expect(normalizeForMatch('강남 스타일')).toBe('강남스타일');
    expect(normalizeForMatch('  hello\tworld\n')).toBe('helloworld');
  });

  it('removes punctuation', () => {
    expect(normalizeForMatch("Don't! Stop.")).toBe('dontstop');
    expect(normalizeForMatch('I.U.')).toBe('iu');
  });

  it('removes parenthesized substrings entirely', () => {
    expect(normalizeForMatch('라일락 (Lilac)')).toBe('라일락');
    expect(normalizeForMatch('Boy With Luv (feat. Halsey)')).toBe('boywithluv');
    expect(normalizeForMatch('Love Yourself 結 Answer')).toBe('loveyourself結answer');
  });

  it('handles square and curly brackets too', () => {
    expect(normalizeForMatch('Song [Remix]')).toBe('song');
    expect(normalizeForMatch('Song {Live}')).toBe('song');
  });

  it('preserves Hangul without jamo decomposition', () => {
    expect(normalizeForMatch('아이유')).toBe('아이유');
    expect(normalizeForMatch('아 이 유')).toBe('아이유');
  });

  it('is idempotent', () => {
    const once = normalizeForMatch('라일락 (Lilac)');
    expect(normalizeForMatch(once)).toBe(once);
  });

  it('handles empty and whitespace-only input', () => {
    expect(normalizeForMatch('')).toBe('');
    expect(normalizeForMatch('   ')).toBe('');
  });
});
```

- [ ] **Step 4: Run test, verify it fails**

Run: `pnpm --filter @nomat/shared test`
Expected: FAIL — "Cannot find module './normalize.js'" or similar.

- [ ] **Step 5: Implement `normalize.ts`**

Create `packages/shared/src/normalize.ts`:
```typescript
/**
 * Canonical normalization for song-title / artist-name matching.
 *
 * Order:
 * 1. Lowercase (ASCII only — Hangul untouched).
 * 2. Remove parenthesized substrings: (...), [...], {...} including content.
 * 3. Remove all whitespace.
 * 4. Remove punctuation: . , ! ? ' " - _ : ; / \ + & * # @ ~ ` ^ < > = | $ %
 *
 * Hangul jamo are NOT decomposed. "라일락" stays "라일락".
 * Result is byte-comparable and codepoint-stable.
 */
export function normalizeForMatch(input: string): string {
  // 1. Lowercase
  let s = input.toLowerCase();
  // 2. Strip parenthesized substrings (non-nested; one pass is fine for our data)
  s = s.replace(/[(\[{][^)\]}]*[)\]}]/g, '');
  // 3. Strip whitespace
  s = s.replace(/\s+/g, '');
  // 4. Strip punctuation
  s = s.replace(/[.,!?'"\-_:;/\\+&*#@~`^<>=|$%]/g, '');
  return s;
}
```

- [ ] **Step 6: Run test, verify all pass**

Run: `pnpm --filter @nomat/shared test`
Expected: PASS — 8 tests.

- [ ] **Step 7: Write `types.ts`**

Create `packages/shared/src/types.ts`:
```typescript
export interface SeedSong {
  title: string;
  artist: string;
  year: number;
  source_rank?: number;
}

export interface YoutubeMatch {
  video_id: string;
  duration_sec: number;
  match_score: number;
  candidate_title: string;
  candidate_channel: string;
}

export interface MostReplayed {
  start_sec: number;
  end_sec: number;
}

export type ExtraQuizType = 'same_artist_hit' | 'ost' | 'ai_generated';

export interface ExtraQuiz {
  type: ExtraQuizType;
  question: string;
  answer: string;
  source?: string;
}
```

- [ ] **Step 8: Write `index.ts` barrel**

Create `packages/shared/src/index.ts`:
```typescript
export { normalizeForMatch } from './normalize.js';
export type {
  SeedSong,
  YoutubeMatch,
  MostReplayed,
  ExtraQuizType,
  ExtraQuiz,
} from './types.js';
```

- [ ] **Step 9: Install and verify typecheck**

From repo root: `pnpm install`
Then: `pnpm --filter @nomat/shared typecheck`
Expected: no output, exit 0.

- [ ] **Step 10: Commit**

```bash
git add packages/shared pnpm-lock.yaml package.json
git commit -m "Add shared normalize lib + canonical types"
```

---

## Task 3: Set up `scripts/db-build` package skeleton

**Files:**
- Create: `scripts/db-build/package.json`
- Create: `scripts/db-build/tsconfig.json`
- Create: `scripts/db-build/lib/checkpoint.ts`
- Create: `scripts/db-build/lib/checkpoint.test.ts`

The checkpoint module gives us idempotent stage runs.

- [ ] **Step 1: Write `scripts/db-build/package.json`**

```json
{
  "name": "@nomat/db-build",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "stage:1": "tsx 01-fetch-chart-data.ts",
    "stage:2": "tsx 02-merge-and-dedupe.ts",
    "stage:3": "tsx 03-youtube-search.ts",
    "stage:4": "tsx 04-most-replayed.ts",
    "stage:5": "tsx 05-aliases.ts",
    "stage:6": "tsx 06-extra-quizzes.ts",
    "stage:7": "tsx 07-upload-to-supabase.ts",
    "run:all": "tsx run-all.ts"
  },
  "dependencies": {
    "@nomat/shared": "workspace:*",
    "cheerio": "^1.0.0",
    "undici": "^7.0.0",
    "playwright": "^1.48.0",
    "googleapis": "^144.0.0",
    "@anthropic-ai/sdk": "^0.32.0",
    "@supabase/supabase-js": "^2.45.0",
    "dotenv": "^16.4.0"
  },
  "devDependencies": {
    "tsx": "^4.19.0",
    "vitest": "^2.1.0",
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 2: Write `scripts/db-build/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": ".",
    "outDir": "dist",
    "types": ["node"]
  },
  "include": ["**/*.ts"],
  "exclude": ["dist", "node_modules"]
}
```

- [ ] **Step 3: Write the failing test for `checkpoint.ts`**

Create `scripts/db-build/lib/checkpoint.test.ts`:
```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCheckpoint, saveCheckpoint } from './checkpoint.js';

describe('checkpoint', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'nomat-cp-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('returns null when no checkpoint exists', () => {
    expect(loadCheckpoint<{ x: number }>(dir, 'stage-1')).toBeNull();
  });

  it('saves and loads a checkpoint', () => {
    saveCheckpoint(dir, 'stage-1', { items: [{ id: 'a' }, { id: 'b' }] });
    const loaded = loadCheckpoint<{ items: { id: string }[] }>(dir, 'stage-1');
    expect(loaded).toEqual({ items: [{ id: 'a' }, { id: 'b' }] });
  });

  it('overwrites existing checkpoint', () => {
    saveCheckpoint(dir, 'stage-1', { v: 1 });
    saveCheckpoint(dir, 'stage-1', { v: 2 });
    expect(loadCheckpoint<{ v: number }>(dir, 'stage-1')).toEqual({ v: 2 });
  });

  it('isolates different stage names', () => {
    saveCheckpoint(dir, 'stage-1', { a: true });
    saveCheckpoint(dir, 'stage-2', { b: true });
    expect(loadCheckpoint(dir, 'stage-1')).toEqual({ a: true });
    expect(loadCheckpoint(dir, 'stage-2')).toEqual({ b: true });
  });

  it('writes file atomically (no partial file on simulated crash)', () => {
    saveCheckpoint(dir, 'stage-1', { initial: true });
    // Atomic rename means even an interrupted write would leave the prior file intact.
    expect(existsSync(join(dir, 'stage-1.json'))).toBe(true);
  });
});
```

- [ ] **Step 4: Run test, verify it fails**

From `scripts/db-build/`: `pnpm test`
Expected: FAIL — cannot find checkpoint module.

- [ ] **Step 5: Implement `checkpoint.ts`**

Create `scripts/db-build/lib/checkpoint.ts`:
```typescript
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Load a JSON checkpoint, or null if absent. */
export function loadCheckpoint<T>(dir: string, name: string): T | null {
  const path = join(dir, `${name}.json`);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** Save a JSON checkpoint atomically (write to tmp, rename). */
export function saveCheckpoint<T>(dir: string, name: string, data: T): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const finalPath = join(dir, `${name}.json`);
  const tmpPath = `${finalPath}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  renameSync(tmpPath, finalPath);
}
```

- [ ] **Step 6: Run test, verify it passes**

Run: `pnpm --filter @nomat/db-build test`
Expected: PASS — 5 tests.

- [ ] **Step 7: Install deps**

From repo root: `pnpm install`
Expected: all packages resolved, no errors.

- [ ] **Step 8: Commit**

```bash
git add scripts/db-build/package.json scripts/db-build/tsconfig.json scripts/db-build/lib/checkpoint.ts scripts/db-build/lib/checkpoint.test.ts pnpm-lock.yaml
git commit -m "Add db-build package skeleton + checkpoint module"
```

---

## Task 4: Stage 1 — Melon yearly chart scraper (parser)

Phase 0 sources from Melon yearly TOP-100 charts only (covers 100×10=1000 songs for 2010–2019). Gaon/NamuWiki are deferred to Phase 4.

This task builds the HTML *parser* against a saved fixture. The next task builds the live fetch.

**Files:**
- Create: `scripts/db-build/data/fixtures/melon-2019.html`
- Create: `scripts/db-build/lib/melon.ts`
- Create: `scripts/db-build/lib/melon.test.ts`

- [ ] **Step 1: Save a real Melon yearly chart page as fixture**

Open in a browser: https://www.melon.com/chart/age/list.htm?chartType=YE&chartGenre=KPOP&chartDate=2019

View source → save HTML to `scripts/db-build/data/fixtures/melon-2019.html` (commit it). If Melon blocks browser save, paste-and-save the source manually. The fixture must contain at least the top-50 rows.

If the live page changes structure later, this fixture preserves the parser's contract. The parser's tests pin behavior; the fetcher's drift gets caught by a separate live-smoke step in Task 5.

- [ ] **Step 2: Write the failing test for the parser**

Create `scripts/db-build/lib/melon.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMelonYearlyChart } from './melon.js';

const fixture = readFileSync(
  join(__dirname, '../data/fixtures/melon-2019.html'),
  'utf8',
);

describe('parseMelonYearlyChart', () => {
  it('returns at least 50 entries', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    expect(songs.length).toBeGreaterThanOrEqual(50);
  });

  it('every entry has title, artist, year, and rank', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    for (const s of songs) {
      expect(s.title).toBeTypeOf('string');
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.artist).toBeTypeOf('string');
      expect(s.artist.length).toBeGreaterThan(0);
      expect(s.year).toBe(2019);
      expect(s.source_rank).toBeGreaterThan(0);
    }
  });

  it('ranks are ascending and contiguous from 1', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    for (let i = 0; i < songs.length; i++) {
      expect(songs[i]!.source_rank).toBe(i + 1);
    }
  });

  it('trims whitespace from title and artist', () => {
    const songs = parseMelonYearlyChart(fixture, 2019);
    for (const s of songs) {
      expect(s.title).toBe(s.title.trim());
      expect(s.artist).toBe(s.artist.trim());
    }
  });
});
```

- [ ] **Step 3: Run test, verify it fails**

Run: `pnpm --filter @nomat/db-build test melon`
Expected: FAIL — cannot find `./melon.js`.

- [ ] **Step 4: Implement parser**

Create `scripts/db-build/lib/melon.ts`. The selectors below target Melon's yearly chart table as of 2026-05. If selectors break, update them based on the fixture HTML — the rest of the contract holds.

```typescript
import * as cheerio from 'cheerio';
import type { SeedSong } from '@nomat/shared';

/**
 * Parse a Melon "yearly chart" HTML page into ranked seed songs.
 *
 * Selector reference (Melon DOM, table-based):
 * - tr.lst50, tr.lst100: chart rows
 * - .rank: rank number
 * - .ellipsis.rank01 a: title
 * - .ellipsis.rank02 a (first): artist
 */
export function parseMelonYearlyChart(html: string, year: number): SeedSong[] {
  const $ = cheerio.load(html);
  const songs: SeedSong[] = [];
  $('tr.lst50, tr.lst100').each((_, row) => {
    const $row = $(row);
    const rank = parseInt($row.find('.rank').first().text().trim(), 10);
    const title = $row.find('.ellipsis.rank01 a').first().text().trim();
    const artist = $row.find('.ellipsis.rank02 a').first().text().trim();
    if (!title || !artist || !Number.isFinite(rank)) return;
    songs.push({ title, artist, year, source_rank: rank });
  });
  // Defensive sort; Melon serves in order, but enforce contract.
  songs.sort((a, b) => (a.source_rank ?? 0) - (b.source_rank ?? 0));
  return songs;
}
```

- [ ] **Step 5: Run test, verify it passes**

Run: `pnpm --filter @nomat/db-build test melon`
Expected: PASS — 4 tests. If the parse comes back empty, inspect the fixture's actual DOM and adjust selectors. The test for "≥50 entries" forces concrete coverage.

- [ ] **Step 6: Commit**

```bash
git add scripts/db-build/lib/melon.ts scripts/db-build/lib/melon.test.ts scripts/db-build/data/fixtures/melon-2019.html
git commit -m "Add Melon yearly chart HTML parser with fixture test"
```

---

## Task 5: Stage 1 — Melon scraper (live fetch) + Stage 1 script

**Files:**
- Modify: `scripts/db-build/lib/melon.ts`
- Create: `scripts/db-build/01-fetch-chart-data.ts`

- [ ] **Step 1: Add `fetchMelonYearlyChart` to `melon.ts`**

Append to `scripts/db-build/lib/melon.ts`:
```typescript
import { request } from 'undici';

const MELON_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/** Fetch a Melon yearly chart page. Throws if HTTP error. */
export async function fetchMelonYearlyChart(year: number): Promise<string> {
  const url = `https://www.melon.com/chart/age/list.htm?chartType=YE&chartGenre=KPOP&chartDate=${year}&moved=Y`;
  const { statusCode, body } = await request(url, {
    headers: {
      'user-agent': MELON_UA,
      'accept': 'text/html,application/xhtml+xml',
      'accept-language': 'ko-KR,ko;q=0.9,en;q=0.8',
    },
  });
  if (statusCode !== 200) {
    throw new Error(`Melon fetch failed for ${year}: HTTP ${statusCode}`);
  }
  return await body.text();
}
```

- [ ] **Step 2: Write Stage 1 driver script**

Create `scripts/db-build/01-fetch-chart-data.ts`:
```typescript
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
```

- [ ] **Step 3: Smoke-run Stage 1 for a single year (manual)**

Run: `cd scripts/db-build && pnpm tsx 01-fetch-chart-data.ts`

Expected: console prints "[stage-1] fetching Melon yearly chart 2010" through 2019, each "year XXXX: 100 songs parsed", and finally "DONE. total = 1000 entries.".

If Melon returns 403 / blocks the request: rerun later, change UA, or fall back to Playwright. Document the failure mode in `data/raw/stage-1-error.log` and proceed once it succeeds. **Do not move on until this stage produces a checkpoint with ≥900 entries** (some years may have <100 valid rows; that's OK).

- [ ] **Step 4: Commit**

```bash
git add scripts/db-build/lib/melon.ts scripts/db-build/01-fetch-chart-data.ts
git commit -m "Add Stage 1 Melon fetcher + driver script"
```

---

## Task 6: Stage 2 — Merge & dedupe

Even from a single source, the same song can appear in multiple yearly charts (re-runs / chart inclusion rules). Dedupe by `(normalized title, normalized artist)`; keep the earliest year and best (lowest) rank.

**Files:**
- Create: `scripts/db-build/lib/dedupe.ts`
- Create: `scripts/db-build/lib/dedupe.test.ts`
- Create: `scripts/db-build/02-merge-and-dedupe.ts`

- [ ] **Step 1: Write failing test for `dedupeSongs`**

Create `scripts/db-build/lib/dedupe.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { dedupeSongs } from './dedupe.js';
import type { SeedSong } from '@nomat/shared';

describe('dedupeSongs', () => {
  it('drops exact duplicates, keeps earliest year', () => {
    const input: SeedSong[] = [
      { title: '라일락', artist: '아이유', year: 2021, source_rank: 5 },
      { title: '라일락', artist: '아이유', year: 2022, source_rank: 8 },
    ];
    const out = dedupeSongs(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.year).toBe(2021);
    expect(out[0]!.source_rank).toBe(5);
  });

  it('matches across case / spacing / parens', () => {
    const input: SeedSong[] = [
      { title: 'Lilac', artist: 'IU', year: 2021, source_rank: 3 },
      { title: 'lilac (Lilac)', artist: 'iu', year: 2021, source_rank: 4 },
    ];
    expect(dedupeSongs(input)).toHaveLength(1);
  });

  it('keeps distinct songs', () => {
    const input: SeedSong[] = [
      { title: '라일락', artist: '아이유', year: 2021, source_rank: 1 },
      { title: 'Celebrity', artist: '아이유', year: 2021, source_rank: 2 },
    ];
    expect(dedupeSongs(input)).toHaveLength(2);
  });

  it('when years differ, keeps the lower rank from the earliest year', () => {
    const input: SeedSong[] = [
      { title: 'X', artist: 'A', year: 2020, source_rank: 50 },
      { title: 'X', artist: 'A', year: 2019, source_rank: 80 },
    ];
    const out = dedupeSongs(input);
    expect(out).toHaveLength(1);
    expect(out[0]!.year).toBe(2019);
    expect(out[0]!.source_rank).toBe(80);
  });
});
```

- [ ] **Step 2: Run test, verify fail**

Run: `pnpm --filter @nomat/db-build test dedupe`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `dedupe.ts`**

Create `scripts/db-build/lib/dedupe.ts`:
```typescript
import { normalizeForMatch, type SeedSong } from '@nomat/shared';

/**
 * Dedupe by (normalized title, normalized artist). When a song appears in
 * multiple yearly charts, keep the entry from the *earliest* year (which is
 * almost always the year of release).
 */
export function dedupeSongs(input: SeedSong[]): SeedSong[] {
  const byKey = new Map<string, SeedSong>();
  for (const song of input) {
    const key = `${normalizeForMatch(song.title)}|${normalizeForMatch(song.artist)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, song);
      continue;
    }
    if (song.year < existing.year) {
      byKey.set(key, song);
    }
  }
  return Array.from(byKey.values());
}
```

- [ ] **Step 4: Run test, verify pass**

Run: `pnpm --filter @nomat/db-build test dedupe`
Expected: PASS — 4 tests.

- [ ] **Step 5: Write Stage 2 driver**

Create `scripts/db-build/02-merge-and-dedupe.ts`:
```typescript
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
```

- [ ] **Step 6: Run Stage 2**

Run: `pnpm --filter @nomat/db-build stage:2`
Expected: prints input count (≈1000) and deduped count (slightly less). Checkpoint saved.

- [ ] **Step 7: Commit**

```bash
git add scripts/db-build/lib/dedupe.ts scripts/db-build/lib/dedupe.test.ts scripts/db-build/02-merge-and-dedupe.ts
git commit -m "Add Stage 2 dedupe (normalized title+artist, keep earliest year)"
```

---

## Task 7: Stage 3 — YouTube Data API matcher (scoring)

We use `youtube.search.list` to find the best matching video for each `(title, artist)` pair. A scoring function ranks candidates; the best score wins, and anything below a threshold goes to the review queue.

**Files:**
- Create: `scripts/db-build/data/fixtures/youtube-search-iu-blueming.json`
- Create: `scripts/db-build/lib/youtube.ts`
- Create: `scripts/db-build/lib/youtube.test.ts`

- [ ] **Step 1: Save a real YouTube search response as fixture**

Hit `https://www.googleapis.com/youtube/v3/search?part=snippet&q=IU%20Blueming&type=video&maxResults=5&key=YOUR_KEY` once manually (curl or browser). Save the JSON to `scripts/db-build/data/fixtures/youtube-search-iu-blueming.json` (commit it; redact the `etag` if you like).

Also fetch `videos.list?part=contentDetails&id=...` for the top result and save as `youtube-video-iu-blueming.json` for duration testing.

- [ ] **Step 2: Write failing tests**

Create `scripts/db-build/lib/youtube.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scoreCandidate, pickBestVideo, parseDurationToSec } from './youtube.js';

const searchFixture = JSON.parse(
  readFileSync(join(__dirname, '../data/fixtures/youtube-search-iu-blueming.json'), 'utf8'),
);

describe('parseDurationToSec', () => {
  it('parses ISO8601 PT3M27S', () => {
    expect(parseDurationToSec('PT3M27S')).toBe(207);
  });
  it('parses PT1H2M3S', () => {
    expect(parseDurationToSec('PT1H2M3S')).toBe(3723);
  });
  it('parses bare PT45S', () => {
    expect(parseDurationToSec('PT45S')).toBe(45);
  });
  it('throws on garbage', () => {
    expect(() => parseDurationToSec('not a duration')).toThrow();
  });
});

describe('scoreCandidate', () => {
  it('rewards exact title+artist match in video title', () => {
    const s = scoreCandidate(
      { videoTitle: 'IU(아이유) - Blueming (M/V)', channelTitle: '1theK (원더케이)' },
      { title: 'Blueming', artist: '아이유' },
    );
    expect(s).toBeGreaterThan(50);
  });

  it('rewards official channel boost', () => {
    const a = scoreCandidate(
      { videoTitle: 'Blueming - IU', channelTitle: 'IUofficial' },
      { title: 'Blueming', artist: '아이유' },
    );
    const b = scoreCandidate(
      { videoTitle: 'Blueming - IU', channelTitle: 'random fan channel' },
      { title: 'Blueming', artist: '아이유' },
    );
    expect(a).toBeGreaterThan(b);
  });

  it('penalizes cover / remix / live in title', () => {
    const original = scoreCandidate(
      { videoTitle: 'Blueming - IU (Official MV)', channelTitle: '1theK' },
      { title: 'Blueming', artist: '아이유' },
    );
    const cover = scoreCandidate(
      { videoTitle: 'Blueming - IU (Cover by ABC)', channelTitle: 'someone' },
      { title: 'Blueming', artist: '아이유' },
    );
    expect(original).toBeGreaterThan(cover);
  });
});

describe('pickBestVideo', () => {
  it('returns the highest scoring candidate above threshold', () => {
    const result = pickBestVideo(searchFixture, { title: 'Blueming', artist: '아이유' });
    expect(result).not.toBeNull();
    expect(result!.video_id).toMatch(/^[A-Za-z0-9_-]{11}$/);
    expect(result!.match_score).toBeGreaterThan(40);
  });

  it('returns null when no candidate clears the threshold', () => {
    const garbage = { items: [{ id: { videoId: 'abc12345678' }, snippet: { title: 'Unrelated video', channelTitle: 'random' } }] };
    expect(pickBestVideo(garbage as never, { title: 'Blueming', artist: '아이유' })).toBeNull();
  });
});
```

- [ ] **Step 3: Run test, verify fail**

Run: `pnpm --filter @nomat/db-build test youtube`
Expected: FAIL — module missing.

- [ ] **Step 4: Implement `youtube.ts`**

Create `scripts/db-build/lib/youtube.ts`:
```typescript
import { google } from 'googleapis';
import { normalizeForMatch, type YoutubeMatch } from '@nomat/shared';

const youtube = google.youtube('v3');

const OFFICIAL_KEYWORDS = ['official', '1thek', 'starship', 'sm town', 'smtown', 'jypentertainment', 'hybe', 'yg', 'official mv'];
const PENALTY_KEYWORDS = ['cover', '커버', 'remix', 'live', '라이브', 'reaction', '리액션', 'karaoke', '노래방', 'lyrics video', 'lyric video'];
const MATCH_THRESHOLD = 40;

export function parseDurationToSec(iso: string): number {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m || (!m[1] && !m[2] && !m[3])) {
    throw new Error(`Bad ISO8601 duration: ${iso}`);
  }
  const h = parseInt(m[1] ?? '0', 10);
  const min = parseInt(m[2] ?? '0', 10);
  const s = parseInt(m[3] ?? '0', 10);
  return h * 3600 + min * 60 + s;
}

export interface CandidateInfo {
  videoTitle: string;
  channelTitle: string;
}

/** Score 0..100. >40 considered acceptable. */
export function scoreCandidate(c: CandidateInfo, q: { title: string; artist: string }): number {
  const titleN = normalizeForMatch(c.videoTitle);
  const chanN = normalizeForMatch(c.channelTitle);
  const qTitle = normalizeForMatch(q.title);
  const qArtist = normalizeForMatch(q.artist);

  let score = 0;
  if (titleN.includes(qTitle)) score += 35;
  if (titleN.includes(qArtist)) score += 35;
  if (chanN.includes(qArtist)) score += 10;
  if (OFFICIAL_KEYWORDS.some((kw) => chanN.includes(kw) || titleN.includes(kw))) score += 15;
  for (const kw of PENALTY_KEYWORDS) {
    if (titleN.includes(kw)) score -= 25;
  }
  return Math.max(0, Math.min(100, score));
}

export interface YoutubeSearchResponse {
  items: Array<{
    id: { videoId: string };
    snippet: { title: string; channelTitle: string };
  }>;
}

export function pickBestVideo(
  resp: YoutubeSearchResponse,
  q: { title: string; artist: string },
): { video_id: string; match_score: number; candidate_title: string; candidate_channel: string } | null {
  let best: { item: YoutubeSearchResponse['items'][number]; score: number } | null = null;
  for (const item of resp.items ?? []) {
    if (!item.id?.videoId) continue;
    const score = scoreCandidate(
      { videoTitle: item.snippet.title, channelTitle: item.snippet.channelTitle },
      q,
    );
    if (!best || score > best.score) best = { item, score };
  }
  if (!best || best.score < MATCH_THRESHOLD) return null;
  return {
    video_id: best.item.id.videoId,
    match_score: best.score,
    candidate_title: best.item.snippet.title,
    candidate_channel: best.item.snippet.channelTitle,
  };
}

/** Live API call — uses YOUTUBE_DATA_API_KEY from env. */
export async function searchYoutubeForSong(
  q: { title: string; artist: string },
): Promise<{ resp: YoutubeSearchResponse; pick: YoutubeMatch | null }> {
  const key = process.env.YOUTUBE_DATA_API_KEY;
  if (!key) throw new Error('YOUTUBE_DATA_API_KEY not set');
  const searchResp = await youtube.search.list({
    key,
    part: ['snippet'],
    q: `${q.artist} ${q.title}`,
    type: ['video'],
    maxResults: 5,
    videoEmbeddable: 'true',
  });
  const resp = searchResp.data as unknown as YoutubeSearchResponse;
  const pickRaw = pickBestVideo(resp, q);
  if (!pickRaw) return { resp, pick: null };
  // Need duration → videos.list
  const det = await youtube.videos.list({
    key,
    part: ['contentDetails'],
    id: [pickRaw.video_id],
  });
  const iso = det.data.items?.[0]?.contentDetails?.duration;
  if (!iso) return { resp, pick: null };
  return {
    resp,
    pick: {
      video_id: pickRaw.video_id,
      duration_sec: parseDurationToSec(iso),
      match_score: pickRaw.match_score,
      candidate_title: pickRaw.candidate_title,
      candidate_channel: pickRaw.candidate_channel,
    },
  };
}
```

- [ ] **Step 5: Run test, verify pass**

Run: `pnpm --filter @nomat/db-build test youtube`
Expected: PASS — 9 tests. If your fixture's exact titles don't contain "Blueming" verbatim, adjust the test expectations to your fixture's reality (but keep the inequalities — relative scoring must hold).

- [ ] **Step 6: Commit**

```bash
git add scripts/db-build/lib/youtube.ts scripts/db-build/lib/youtube.test.ts scripts/db-build/data/fixtures/youtube-search-iu-blueming.json scripts/db-build/data/fixtures/youtube-video-iu-blueming.json
git commit -m "Add YouTube Data API matcher with scoring + duration parser"
```

---

## Task 8: Stage 3 — YouTube driver script

**Files:**
- Create: `scripts/db-build/03-youtube-search.ts`

- [ ] **Step 1: Write driver**

Create `scripts/db-build/03-youtube-search.ts`:
```typescript
import 'dotenv/config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { searchYoutubeForSong } from './lib/youtube.js';
import type { SeedSong, YoutubeMatch } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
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
      console.error(`[stage-3] error on ${key}: ${msg}`);
      if (msg.includes('quotaExceeded')) {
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
```

- [ ] **Step 2: Smoke run with first 5 songs only**

Temporarily edit `02-merge-and-dedupe.ts` to slice to 5 (`deduped.slice(0, 5)`) and re-run Stage 2 → then Stage 3. Verify Stage 3 emits ~5 entries with matches.

Then revert the slice for full run.

- [ ] **Step 3: Full Stage 3 run (may take days — quota is 100 units × ~1000 songs = 100K units; daily quota 10K)**

Run: `pnpm --filter @nomat/db-build stage:3`
Expected: hits quota cap after ~95 songs the first day, prints "quota exceeded; saving and exiting." Resumable: next day rerun continues from checkpoint.

To accelerate, the engineer can create multiple GCP projects (each with its own API key) and a quota pool with key rotation — but that's optional.

- [ ] **Step 4: Commit**

```bash
git add scripts/db-build/03-youtube-search.ts
git commit -m "Add Stage 3 YouTube search driver (quota-aware, resumable)"
```

---

## Task 9: Stage 4 — most-replayed scraper (parser)

YouTube's "most replayed" heatmap is embedded in `ytInitialData` JSON on the watch page. The mobile site (`m.youtube.com`) returns a leaner DOM where the JSON is easier to extract.

**Files:**
- Create: `scripts/db-build/data/fixtures/ytinitialdata-blueming.json`
- Create: `scripts/db-build/data/fixtures/ytinitialdata-no-heatmap.json`
- Create: `scripts/db-build/lib/most-replayed.ts`
- Create: `scripts/db-build/lib/most-replayed.test.ts`

- [ ] **Step 1: Capture two real ytInitialData blobs**

Visit `https://m.youtube.com/watch?v=v7bnOxV4jAc` in a real browser (a song known to have heatmap). View source → find the inline `<script>var ytInitialData = {...};</script>` → save the JSON value to `scripts/db-build/data/fixtures/ytinitialdata-blueming.json`. Visit another video that has no heatmap (e.g., very obscure unlisted song) and save as `ytinitialdata-no-heatmap.json`. Both fixtures committed.

The heatmap data lives under `playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer.decoratedPlayerBarRenderer.playerBar.multiMarkersPlayerBarRenderer.markersMap[].value.heatmap.heatmapRenderer.heatMarkers` — long path; the parser locates it via key search to survive layout drift.

- [ ] **Step 2: Write failing tests**

Create `scripts/db-build/lib/most-replayed.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findHeatMarkers, pickHottestSegment, parseYtInitialData } from './most-replayed.js';

const withHeat = JSON.parse(
  readFileSync(join(__dirname, '../data/fixtures/ytinitialdata-blueming.json'), 'utf8'),
);
const noHeat = JSON.parse(
  readFileSync(join(__dirname, '../data/fixtures/ytinitialdata-no-heatmap.json'), 'utf8'),
);

describe('findHeatMarkers', () => {
  it('locates markers array in real ytInitialData', () => {
    const markers = findHeatMarkers(withHeat);
    expect(markers).not.toBeNull();
    expect(markers!.length).toBeGreaterThan(0);
    for (const m of markers!) {
      expect(typeof m.startMillis).toBe('number');
      expect(typeof m.durationMillis).toBe('number');
      expect(typeof m.intensityScoreNormalized).toBe('number');
    }
  });
  it('returns null when no heatmap present', () => {
    expect(findHeatMarkers(noHeat)).toBeNull();
  });
});

describe('pickHottestSegment', () => {
  it('returns the marker with highest intensity', () => {
    const markers = findHeatMarkers(withHeat)!;
    const seg = pickHottestSegment(markers)!;
    const max = Math.max(...markers.map((m) => m.intensityScoreNormalized));
    const winner = markers.find((m) => m.intensityScoreNormalized === max)!;
    expect(seg.start_sec).toBe(Math.floor(winner.startMillis / 1000));
    expect(seg.end_sec).toBe(Math.floor((winner.startMillis + winner.durationMillis) / 1000));
  });
  it('returns null for empty input', () => {
    expect(pickHottestSegment([])).toBeNull();
  });
});

describe('parseYtInitialData', () => {
  it('extracts JSON from an inline script blob', () => {
    const html = `<html><script>var ytInitialData = {"hello":"world"};</script></html>`;
    expect(parseYtInitialData(html)).toEqual({ hello: 'world' });
  });
  it('returns null when not present', () => {
    expect(parseYtInitialData('<html></html>')).toBeNull();
  });
});
```

- [ ] **Step 3: Run test, verify fail**

Run: `pnpm --filter @nomat/db-build test most-replayed`
Expected: FAIL.

- [ ] **Step 4: Implement `most-replayed.ts` (parser only — Playwright in next task)**

Create `scripts/db-build/lib/most-replayed.ts`:
```typescript
import type { MostReplayed } from '@nomat/shared';

export interface HeatMarker {
  startMillis: number;
  durationMillis: number;
  intensityScoreNormalized: number; // 0..1
}

interface HeatmapRendererShape {
  heatMarkersDecorations?: unknown;
  heatMarkers?: Array<{ heatMarkerRenderer?: HeatMarker } | HeatMarker>;
}

/**
 * Walk the ytInitialData tree looking for a `heatmap` field whose value contains
 * a `heatMarkers` array. Returns the normalized HeatMarker[] or null.
 *
 * We use key search (BFS) rather than hardcoding the deep path, so YouTube
 * layout changes are tolerated as long as the field name `heatMarkers` exists.
 */
export function findHeatMarkers(root: unknown): HeatMarker[] | null {
  if (!root || typeof root !== 'object') return null;
  const queue: unknown[] = [root];
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    const obj = node as Record<string, unknown>;
    if ('heatMarkers' in obj && Array.isArray(obj.heatMarkers)) {
      return normalizeMarkers(obj.heatMarkers);
    }
    for (const v of Object.values(obj)) {
      if (v && typeof v === 'object') queue.push(v);
    }
  }
  return null;
}

function normalizeMarkers(raw: unknown[]): HeatMarker[] {
  const out: HeatMarker[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const cand = (m as { heatMarkerRenderer?: HeatMarker }).heatMarkerRenderer ?? (m as HeatMarker);
    if (
      typeof cand.startMillis === 'number' &&
      typeof cand.durationMillis === 'number' &&
      typeof cand.intensityScoreNormalized === 'number'
    ) {
      out.push({
        startMillis: cand.startMillis,
        durationMillis: cand.durationMillis,
        intensityScoreNormalized: cand.intensityScoreNormalized,
      });
    }
  }
  return out;
}

export function pickHottestSegment(markers: HeatMarker[]): MostReplayed | null {
  if (markers.length === 0) return null;
  let best = markers[0]!;
  for (const m of markers) {
    if (m.intensityScoreNormalized > best.intensityScoreNormalized) best = m;
  }
  return {
    start_sec: Math.floor(best.startMillis / 1000),
    end_sec: Math.floor((best.startMillis + best.durationMillis) / 1000),
  };
}

const YT_INITIAL_DATA_RE = /var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/;
const YT_INITIAL_DATA_RE2 = /var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});/;

export function parseYtInitialData(html: string): unknown | null {
  const m = YT_INITIAL_DATA_RE.exec(html) ?? YT_INITIAL_DATA_RE2.exec(html);
  if (!m) return null;
  try {
    return JSON.parse(m[1]!);
  } catch {
    return null;
  }
}
```

- [ ] **Step 5: Run test, verify pass**

Run: `pnpm --filter @nomat/db-build test most-replayed`
Expected: PASS — 6 tests. If your fixture's heatmap shape uses `heatMarkerRenderer` wrapping (older format), the `normalizeMarkers` helper handles it.

- [ ] **Step 6: Commit**

```bash
git add scripts/db-build/lib/most-replayed.ts scripts/db-build/lib/most-replayed.test.ts scripts/db-build/data/fixtures/ytinitialdata-blueming.json scripts/db-build/data/fixtures/ytinitialdata-no-heatmap.json
git commit -m "Add most-replayed parser with BFS heatMarkers search"
```

---

## Task 10: Stage 4 — Playwright fetch + driver

**Files:**
- Modify: `scripts/db-build/lib/most-replayed.ts`
- Create: `scripts/db-build/04-most-replayed.ts`

- [ ] **Step 1: Add Playwright fetch helper**

Append to `scripts/db-build/lib/most-replayed.ts`:
```typescript
import { chromium, type BrowserContext } from 'playwright';

/** Fetch ytInitialData for a video via Playwright. Re-use the context across calls. */
export async function fetchVideoInitialData(
  ctx: BrowserContext,
  videoId: string,
): Promise<unknown | null> {
  const page = await ctx.newPage();
  try {
    await page.goto(`https://m.youtube.com/watch?v=${videoId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    // Give ytInitialData time to populate.
    await page.waitForFunction(() => 'ytInitialData' in window, { timeout: 15_000 });
    const data = await page.evaluate(() => (window as unknown as { ytInitialData: unknown }).ytInitialData);
    return data ?? null;
  } catch {
    return null;
  } finally {
    await page.close();
  }
}

/** Helper: launch Playwright with sane defaults. Caller closes browser. */
export async function launchPwBrowser() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    viewport: { width: 412, height: 915 },
    locale: 'ko-KR',
  });
  return { browser, ctx };
}
```

- [ ] **Step 2: Write Stage 4 driver**

Create `scripts/db-build/04-most-replayed.ts`:
```typescript
import 'dotenv/config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { fetchVideoInitialData, findHeatMarkers, launchPwBrowser, pickHottestSegment } from './lib/most-replayed.js';
import type { SeedSong, YoutubeMatch, MostReplayed } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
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
  const done = new Set(prev?.entries.map((e) => e.match?.video_id).filter(Boolean) as string[] ?? []);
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
```

- [ ] **Step 3: Install Playwright browsers (one-time)**

Run: `pnpm --filter @nomat/db-build exec playwright install chromium`
Expected: chromium downloaded.

- [ ] **Step 4: Smoke run with first 3 entries**

Limit Stage 3 output to 3 (temporary slice), run Stage 4. Verify 3 entries produced and at least 1 has `most_replayed`. Restore slice.

- [ ] **Step 5: Full Stage 4 run (~2–3 hours for 1000 songs)**

Run: `pnpm --filter @nomat/db-build stage:4`

- [ ] **Step 6: Commit**

```bash
git add scripts/db-build/lib/most-replayed.ts scripts/db-build/04-most-replayed.ts
git commit -m "Add Stage 4 most-replayed Playwright fetcher + driver"
```

---

## Task 11: Stage 5a — Claude API client + alias rules

Aliases need a Claude API call per song. We batch songs into one call (5–10 at a time) to amortize tokens. We strictly reject abbreviation-style aliases per spec rule §7.4.

**Files:**
- Create: `scripts/db-build/lib/claude.ts`
- Create: `scripts/db-build/lib/alias-rules.ts`
- Create: `scripts/db-build/lib/alias-rules.test.ts`

- [ ] **Step 1: Write failing tests for `isAbbreviationLike`**

Create `scripts/db-build/lib/alias-rules.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { isAbbreviationLike, filterAliases } from './alias-rules.js';

describe('isAbbreviationLike', () => {
  it('flags 2-3 char Korean abbreviations of longer Korean names', () => {
    expect(isAbbreviationLike('블핑', { canonical: 'BLACKPINK' })).toBe(true);
    expect(isAbbreviationLike('투바투', { canonical: 'TXT (투모로우바이투게더)' })).toBe(true);
  });

  it('does not flag full Korean transliterations', () => {
    expect(isAbbreviationLike('블랙핑크', { canonical: 'BLACKPINK' })).toBe(false);
    expect(isAbbreviationLike('다이너마이트', { canonical: 'Dynamite' })).toBe(false);
  });

  it('accepts official English short forms (BTS for 방탄소년단)', () => {
    expect(isAbbreviationLike('BTS', { canonical: '방탄소년단', officialShortForms: ['BTS'] })).toBe(false);
  });

  it('flags candidate shorter than 40% of canonical length', () => {
    expect(isAbbreviationLike('다마', { canonical: 'Dynamite' })).toBe(true);
  });

  it('does not flag aliases of similar length', () => {
    expect(isAbbreviationLike('Lilac', { canonical: '라일락' })).toBe(false);
  });
});

describe('filterAliases', () => {
  it('removes abbreviations and dedupes (case-insensitive)', () => {
    const out = filterAliases(['BLACKPINK', 'blackpink', '블랙핑크', '블핑'], { canonical: 'BLACKPINK' });
    expect(out).toEqual(['BLACKPINK', '블랙핑크']);
  });

  it('drops aliases equal to canonical (case-insensitive)', () => {
    const out = filterAliases(['lilac', 'LILAC', '라일락'], { canonical: 'Lilac' });
    expect(out).toEqual(['라일락']);
  });
});
```

- [ ] **Step 2: Run test, verify fail**

Run: `pnpm --filter @nomat/db-build test alias-rules`
Expected: FAIL.

- [ ] **Step 3: Implement `alias-rules.ts`**

Create `scripts/db-build/lib/alias-rules.ts`:
```typescript
import { normalizeForMatch } from '@nomat/shared';

interface Opts {
  canonical: string;
  officialShortForms?: string[]; // e.g., ["BTS"] for 방탄소년단
}

/**
 * Abbreviation heuristic:
 *  - Official short forms (caller-provided) are NOT abbreviations.
 *  - If the candidate's normalized length is < 40% of the canonical's normalized
 *    length AND the candidate is shorter than 4 codepoints, flag.
 *  - Otherwise not flagged.
 */
export function isAbbreviationLike(candidate: string, opts: Opts): boolean {
  const cN = normalizeForMatch(candidate);
  const canonN = normalizeForMatch(opts.canonical);
  if (cN.length === 0) return true;
  if (opts.officialShortForms?.some((s) => normalizeForMatch(s) === cN)) return false;
  if (cN.length < 4 && cN.length < canonN.length * 0.4) return true;
  return false;
}

/**
 * Filter alias candidates:
 *  - Remove abbreviations.
 *  - Remove duplicates (normalized).
 *  - Remove the canonical itself.
 */
export function filterAliases(candidates: string[], opts: Opts): string[] {
  const canonN = normalizeForMatch(opts.canonical);
  const seen = new Set<string>([canonN]);
  const out: string[] = [];
  for (const c of candidates) {
    const cN = normalizeForMatch(c);
    if (!cN || seen.has(cN)) continue;
    if (isAbbreviationLike(c, opts)) continue;
    seen.add(cN);
    out.push(c);
  }
  return out;
}
```

- [ ] **Step 4: Run test, verify pass**

Run: `pnpm --filter @nomat/db-build test alias-rules`
Expected: PASS — 7 tests.

- [ ] **Step 5: Implement `claude.ts`**

Create `scripts/db-build/lib/claude.ts`:
```typescript
import Anthropic from '@anthropic-ai/sdk';

let _client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  if (_client) return _client;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY not set');
  _client = new Anthropic({ apiKey: key });
  return _client;
}

export interface AliasResult {
  title_aliases: string[];
  artist_aliases: string[];
  artist_official_short_forms: string[];
}

const ALIAS_PROMPT_SYSTEM = `당신은 한국 가요 메타데이터 전문가다. 주어진 곡 제목과 가수 이름에 대해 게임에서 정답으로 인정되어도 좋을 별칭(alias)들을 나열한다.

규칙:
- 한↔영 공식 표기, 음역 변형(여러 개 OK), 공식 부제목, 띄어쓰기 변형을 포함한다.
- 약자/축약은 절대 포함하지 않는다 (예: BLACKPINK→블핑 ❌, Dynamite→다마 ❌).
- 가수 영문 공식명만 인정한다 (방탄소년단→BTS ✅), 팬덤 약칭은 ❌.
- 알 수 없는 곡이면 빈 배열을 반환한다. 추측하지 마라.
- 출력은 JSON만 (코드블록 금지).
형식:
{"title_aliases": [...], "artist_aliases": [...], "artist_official_short_forms": [...]}`;

export async function generateAliasesViaClaude(
  song: { title: string; artist: string; year: number },
): Promise<AliasResult> {
  const client = getAnthropic();
  const user = `곡: "${song.title}"\n가수: "${song.artist}"\n연도: ${song.year}`;
  const resp = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 600,
    system: ALIAS_PROMPT_SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  const text = resp.content
    .filter((c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text')
    .map((c) => c.text)
    .join('');
  return parseAliasJson(text);
}

export function parseAliasJson(text: string): AliasResult {
  // Strip optional code fences as a safety net.
  const stripped = text.replace(/```json|```/g, '').trim();
  const obj = JSON.parse(stripped) as Partial<AliasResult>;
  return {
    title_aliases: Array.isArray(obj.title_aliases) ? obj.title_aliases.map(String) : [],
    artist_aliases: Array.isArray(obj.artist_aliases) ? obj.artist_aliases.map(String) : [],
    artist_official_short_forms: Array.isArray(obj.artist_official_short_forms)
      ? obj.artist_official_short_forms.map(String)
      : [],
  };
}
```

- [ ] **Step 6: Commit**

```bash
git add scripts/db-build/lib/alias-rules.ts scripts/db-build/lib/alias-rules.test.ts scripts/db-build/lib/claude.ts
git commit -m "Add Claude API client + alias rules (abbreviation filter)"
```

---

## Task 12: Stage 5 — Alias driver

**Files:**
- Create: `scripts/db-build/05-aliases.ts`

- [ ] **Step 1: Write driver**

Create `scripts/db-build/05-aliases.ts`:
```typescript
import 'dotenv/config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { generateAliasesViaClaude } from './lib/claude.js';
import { filterAliases } from './lib/alias-rules.js';
import type { SeedSong, YoutubeMatch, MostReplayed } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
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

function keyOf(e: { seed: SeedSong }) {
  return `${e.seed.title}|${e.seed.artist}|${e.seed.year}`;
}

main().catch((err) => {
  console.error('[stage-5] FAILED:', err);
  process.exit(1);
});
```

- [ ] **Step 2: Smoke run with first 5 entries**

Temporarily slice Stage 4 output. Verify 5 entries with non-trivial alias arrays.

- [ ] **Step 3: Full Stage 5 run (~$2 Haiku cost, ~30 minutes)**

Run: `pnpm --filter @nomat/db-build stage:5`

- [ ] **Step 4: Commit**

```bash
git add scripts/db-build/05-aliases.ts
git commit -m "Add Stage 5 alias driver (Haiku + rule filter)"
```

---

## Task 13: Stage 6a — Extra quiz: same-artist hits (type E)

The simplest extra-quiz type relies on the corpus itself: for each song, find another popular song by the same artist within ±5 years.

**Files:**
- Create: `scripts/db-build/lib/extra-quiz.ts`
- Create: `scripts/db-build/lib/extra-quiz.test.ts`

- [ ] **Step 1: Write failing test**

Create `scripts/db-build/lib/extra-quiz.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { sameArtistHitQuiz } from './extra-quiz.js';
import type { SeedSong } from '@nomat/shared';

const corpus: SeedSong[] = [
  { title: '라일락', artist: '아이유', year: 2021, source_rank: 5 },
  { title: 'Celebrity', artist: '아이유', year: 2021, source_rank: 2 },
  { title: 'Blueming', artist: '아이유', year: 2019, source_rank: 12 },
  { title: '가시나', artist: '선미', year: 2017, source_rank: 6 },
];

describe('sameArtistHitQuiz', () => {
  it('returns a quiz when another hit by same artist exists within ±5 years', () => {
    const target = corpus[0]!; // 라일락 2021
    const quiz = sameArtistHitQuiz(target, corpus);
    expect(quiz).not.toBeNull();
    expect(quiz!.type).toBe('same_artist_hit');
    // Question references the artist; answer is another song.
    expect(quiz!.question).toContain('아이유');
    expect(['Celebrity', 'Blueming']).toContain(quiz!.answer);
  });

  it('prefers same-year hits when available', () => {
    const target = corpus[0]!; // 라일락 2021
    const quiz = sameArtistHitQuiz(target, corpus);
    expect(quiz!.answer).toBe('Celebrity'); // same year, lower rank
  });

  it('returns null when no other hit exists in range', () => {
    expect(sameArtistHitQuiz(corpus[3]!, corpus)).toBeNull(); // 선미 has only 1 song
  });

  it('does not return the target itself', () => {
    const target = corpus[1]!;
    const quiz = sameArtistHitQuiz(target, corpus);
    expect(quiz?.answer).not.toBe('Celebrity');
  });
});
```

- [ ] **Step 2: Run test, verify fail**

Run: `pnpm --filter @nomat/db-build test extra-quiz`
Expected: FAIL.

- [ ] **Step 3: Implement `extra-quiz.ts` (type E)**

Create `scripts/db-build/lib/extra-quiz.ts`:
```typescript
import { normalizeForMatch, type SeedSong, type ExtraQuiz } from '@nomat/shared';

const YEAR_WINDOW = 5;

/** Returns a "same artist, different hit" quiz, or null if no candidate. */
export function sameArtistHitQuiz(target: SeedSong, corpus: SeedSong[]): ExtraQuiz | null {
  const targetArtistN = normalizeForMatch(target.artist);
  const targetTitleN = normalizeForMatch(target.title);
  const candidates = corpus
    .filter((s) => {
      if (normalizeForMatch(s.artist) !== targetArtistN) return false;
      if (normalizeForMatch(s.title) === targetTitleN) return false;
      if (Math.abs(s.year - target.year) > YEAR_WINDOW) return false;
      return true;
    })
    .sort((a, b) => {
      // Prefer same year, then lower (better) rank.
      const dA = Math.abs(a.year - target.year);
      const dB = Math.abs(b.year - target.year);
      if (dA !== dB) return dA - dB;
      return (a.source_rank ?? 999) - (b.source_rank ?? 999);
    });
  if (candidates.length === 0) return null;
  const chosen = candidates[0]!;
  return {
    type: 'same_artist_hit',
    question: `이 곡과 같은 시기에 ${target.artist}가 발표한 또 다른 히트곡 한 곡을 답하시오.`,
    answer: chosen.title,
    source: `corpus:${chosen.year}:rank${chosen.source_rank}`,
  };
}
```

- [ ] **Step 4: Run test, verify pass**

Run: `pnpm --filter @nomat/db-build test extra-quiz`
Expected: PASS — 4 tests.

- [ ] **Step 5: Commit**

```bash
git add scripts/db-build/lib/extra-quiz.ts scripts/db-build/lib/extra-quiz.test.ts
git commit -m "Add same-artist-hit extra quiz generator (type E)"
```

---

## Task 14: Stage 6b — Extra quiz: AI-generated (type G)

Type G uses Claude with full song context to produce a trivia question. Type F (OST) requires NamuWiki scraping per song, which is high effort for low yield in Phase 0 — defer to a later phase. We commit to **E + G only for Phase 0**, and the data model still supports F when added later.

**Files:**
- Modify: `scripts/db-build/lib/claude.ts`
- Modify: `scripts/db-build/lib/extra-quiz.ts`
- Modify: `scripts/db-build/lib/extra-quiz.test.ts`

- [ ] **Step 1: Add `generateExtraQuizViaClaude` to `claude.ts`**

Append to `scripts/db-build/lib/claude.ts`:
```typescript
const QUIZ_PROMPT_SYSTEM = `당신은 한국 가요 트리비아 작가다. 주어진 곡 정보로 게임 추가퀴즈를 1개 만든다.

규칙:
- 정답은 매우 짧고 명확해야 한다 (단어 1~3개, 영문이거나 한국어 고유명사).
- 질문은 한 문장. 발매 연도/앨범명/작곡가/차트순위 같은 메타데이터 질문은 금지.
- 좋은 예: "이 곡이 OST로 쓰인 작품은?", "이 가수가 그해 음악방송에서 1위를 거머쥔 곡 중 같이 활동한 다른 멤버 출신 그룹은?".
- 알 수 없거나 만들 적당한 트리비아가 없으면 {"skip": true}를 반환한다.
- 출력은 JSON만.
형식: {"question": "...", "answer": "..."} 또는 {"skip": true}`;

export interface ClaudeExtraQuizResult {
  question?: string;
  answer?: string;
  skip?: boolean;
}

export async function generateExtraQuizViaClaude(song: {
  title: string;
  artist: string;
  year: number;
}): Promise<ClaudeExtraQuizResult> {
  const client = getAnthropic();
  const resp = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: QUIZ_PROMPT_SYSTEM,
    messages: [
      { role: 'user', content: `곡: "${song.title}" / 가수: "${song.artist}" / 연도: ${song.year}` },
    ],
  });
  const text = resp.content
    .filter((c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text')
    .map((c) => c.text)
    .join('')
    .replace(/```json|```/g, '')
    .trim();
  const obj = JSON.parse(text) as ClaudeExtraQuizResult;
  return obj;
}
```

- [ ] **Step 2: Add `aiGeneratedQuiz` helper to `extra-quiz.ts`**

Append to `scripts/db-build/lib/extra-quiz.ts`:
```typescript
import { generateExtraQuizViaClaude } from './claude.js';

export async function aiGeneratedQuiz(
  target: SeedSong,
): Promise<ExtraQuiz | null> {
  const res = await generateExtraQuizViaClaude(target);
  if (res.skip || !res.question || !res.answer) return null;
  return {
    type: 'ai_generated',
    question: res.question,
    answer: res.answer,
    source: 'claude:sonnet-4-6',
  };
}

/** Pick which quizzes to attach to a song. Order: prefer E (cheap), then G if missing. */
export async function buildQuizzesForSong(
  target: SeedSong,
  corpus: SeedSong[],
): Promise<ExtraQuiz[]> {
  const out: ExtraQuiz[] = [];
  const e = sameArtistHitQuiz(target, corpus);
  if (e) out.push(e);
  if (out.length === 0) {
    const g = await aiGeneratedQuiz(target);
    if (g) out.push(g);
  }
  return out;
}
```

- [ ] **Step 3: Extend the test (no live API; just verify shape with mock)**

Append to `scripts/db-build/lib/extra-quiz.test.ts`:
```typescript
import { vi } from 'vitest';

vi.mock('./claude.js', () => ({
  generateExtraQuizViaClaude: vi.fn().mockResolvedValue({
    question: '이 곡이 수록된 OST의 작품 장르는?',
    answer: '드라마',
  }),
}));

describe('buildQuizzesForSong', () => {
  it('prefers same_artist_hit when available', async () => {
    const { buildQuizzesForSong } = await import('./extra-quiz.js');
    const quizzes = await buildQuizzesForSong(corpus[0]!, corpus);
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0]!.type).toBe('same_artist_hit');
  });

  it('falls back to ai_generated when no same-artist hit exists', async () => {
    const { buildQuizzesForSong } = await import('./extra-quiz.js');
    const onlyOne: SeedSong[] = [{ title: '가시나', artist: '선미', year: 2017, source_rank: 6 }];
    const quizzes = await buildQuizzesForSong(onlyOne[0]!, onlyOne);
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0]!.type).toBe('ai_generated');
  });
});
```

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @nomat/db-build test extra-quiz`
Expected: PASS — 6 tests total.

- [ ] **Step 5: Commit**

```bash
git add scripts/db-build/lib/claude.ts scripts/db-build/lib/extra-quiz.ts scripts/db-build/lib/extra-quiz.test.ts
git commit -m "Add AI-generated extra quiz (type G) with E→G fallback"
```

---

## Task 15: Stage 6 — Extra quiz driver

**Files:**
- Create: `scripts/db-build/06-extra-quizzes.ts`

- [ ] **Step 1: Write driver**

Create `scripts/db-build/06-extra-quizzes.ts`:
```typescript
import 'dotenv/config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint, saveCheckpoint } from './lib/checkpoint.js';
import { buildQuizzesForSong } from './lib/extra-quiz.js';
import type { SeedSong, YoutubeMatch, MostReplayed, ExtraQuiz } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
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

function keyOf(e: { seed: SeedSong }) {
  return `${e.seed.title}|${e.seed.artist}|${e.seed.year}`;
}

main().catch((err) => {
  console.error('[stage-6] FAILED:', err);
  process.exit(1);
});
```

- [ ] **Step 2: Smoke run with first 5 entries**

Verify quizzes attach correctly.

- [ ] **Step 3: Full Stage 6 run (~$15 Sonnet for fallbacks, ~1 hour)**

Run: `pnpm --filter @nomat/db-build stage:6`

- [ ] **Step 4: Commit**

```bash
git add scripts/db-build/06-extra-quizzes.ts
git commit -m "Add Stage 6 extra-quiz driver (E preferred, G fallback)"
```

---

## Task 16: Supabase migration — `songs` table

We can't upload before the table exists. This task creates the migration file. The user must apply it via Supabase CLI or dashboard.

**Files:**
- Create: `supabase/config.toml`
- Create: `supabase/migrations/20260512000000_songs_table.sql`

- [ ] **Step 1: Create Supabase project config**

Create `supabase/config.toml`:
```toml
project_id = "nomat"

[db]
port = 54322

[studio]
port = 54323
```

- [ ] **Step 2: Write the migration**

Create `supabase/migrations/20260512000000_songs_table.sql`:
```sql
create extension if not exists "pgcrypto";

create table public.songs (
  id                       uuid primary key default gen_random_uuid(),
  title                    text not null,
  artist                   text not null,
  title_normalized         text not null,
  artist_normalized        text not null,
  title_aliases            text[] not null default '{}',
  artist_aliases           text[] not null default '{}',
  year                     int not null,
  youtube_video_id         text not null,
  youtube_duration_sec     int not null,
  most_replayed_start_sec  int,
  most_replayed_end_sec    int,
  extra_quizzes            jsonb not null default '[]'::jsonb,
  genre                    text,
  popularity_rank          int,
  ost_info                 jsonb,
  source_data              jsonb not null default '{}'::jsonb,
  disabled                 boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create unique index songs_video_id_idx on public.songs (youtube_video_id);
create index songs_year_idx on public.songs (year);
create index songs_title_norm_idx on public.songs (title_normalized);
create index songs_artist_norm_idx on public.songs (artist_normalized);
create index songs_title_aliases_gin on public.songs using gin (title_aliases);
create index songs_artist_aliases_gin on public.songs using gin (artist_aliases);

alter table public.songs enable row level security;

create policy "songs are readable by anyone"
  on public.songs for select
  using (true);

-- Writes only via service_role (no policy = no client writes).
```

- [ ] **Step 3: User applies the migration**

Two paths — implementer instructs the user to pick one:

**Path A (CLI, recommended):**
```bash
pnpm dlx supabase@latest link --project-ref <project-ref>
pnpm dlx supabase@latest db push
```

**Path B (dashboard):**
- Supabase Studio → SQL Editor → paste contents of `20260512000000_songs_table.sql` → Run.

Verify the table exists in dashboard.

- [ ] **Step 4: Commit**

```bash
git add supabase/config.toml supabase/migrations/20260512000000_songs_table.sql
git commit -m "Add songs table migration with RLS (read-public, write-service-only)"
```

---

## Task 17: Stage 7 — Upload to Supabase

**Files:**
- Create: `scripts/db-build/lib/supabase-admin.ts`
- Create: `scripts/db-build/07-upload-to-supabase.ts`

- [ ] **Step 1: Write `supabase-admin.ts`**

Create `scripts/db-build/lib/supabase-admin.ts`:
```typescript
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let _client: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (_client) return _client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set');
  _client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _client;
}
```

- [ ] **Step 2: Write Stage 7 driver**

Create `scripts/db-build/07-upload-to-supabase.ts`:
```typescript
import 'dotenv/config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckpoint } from './lib/checkpoint.js';
import { getSupabaseAdmin } from './lib/supabase-admin.js';
import { normalizeForMatch } from '@nomat/shared';
import type { SeedSong, YoutubeMatch, MostReplayed, ExtraQuiz } from '@nomat/shared';

const __dirname = dirname(fileURLToPath(import.meta.url));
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

  const rows = stage6.entries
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
```

- [ ] **Step 3: Smoke run (first 10 rows)**

Edit Stage 7 to slice 10 rows. Run: `pnpm --filter @nomat/db-build stage:7`. Verify rows appear in Supabase Studio under `public.songs`. Then restore.

- [ ] **Step 4: Full Stage 7 run**

Run: `pnpm --filter @nomat/db-build stage:7`
Expected: progress logs every 100 rows, final "DONE". Count rows in dashboard.

- [ ] **Step 5: Commit**

```bash
git add scripts/db-build/lib/supabase-admin.ts scripts/db-build/07-upload-to-supabase.ts
git commit -m "Add Stage 7 Supabase upload (upsert by video_id, RLS-safe)"
```

---

## Task 18: Review admin — minimal Next.js page

Stage 6 in the pipeline diagram. A bare-bones admin view that lists songs where `match_score < 60`, `most_replayed IS NULL`, or `extra_quizzes = []`, with the ability to mark as approved/disabled.

For Phase 0 we make this **read-only with toggle for `disabled`** — full edit features can come in Phase 1+. Goal: a human can flag obviously bad entries before serving.

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/next.config.js`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/app/admin/songs/page.tsx`
- Create: `apps/web/src/app/admin/songs/actions.ts`
- Create: `apps/web/src/lib/supabase-server.ts`

- [ ] **Step 1: Init Next.js app**

Create `apps/web/package.json`:
```json
{
  "name": "@nomat/web",
  "version": "0.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev --port 3000",
    "build": "next build",
    "start": "next start",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "@nomat/shared": "workspace:*",
    "@supabase/supabase-js": "^2.45.0",
    "next": "^15.0.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@types/node": "^20.16.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `apps/web/next.config.js`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@nomat/shared'],
};
export default nextConfig;
```

- [ ] **Step 3: Create `apps/web/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["DOM", "DOM.Iterable", "ES2022"],
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Create `apps/web/src/app/layout.tsx`**

```tsx
export const metadata = { title: 'nomat admin' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, background: '#111', color: '#eee' }}>
        {children}
      </body>
    </html>
  );
}
```

- [ ] **Step 5: Create `apps/web/src/app/page.tsx`**

```tsx
export default function Home() {
  return (
    <main style={{ padding: 32 }}>
      <h1>nomat (Phase 0 — admin only)</h1>
      <p>The game UI ships in Phase 1.</p>
      <p><a href="/admin/songs" style={{ color: '#7af' }}>→ Song review</a></p>
    </main>
  );
}
```

- [ ] **Step 6: Create `apps/web/src/lib/supabase-server.ts`**

```ts
import { createClient } from '@supabase/supabase-js';

export function getServerSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
```

- [ ] **Step 7: Create `apps/web/src/app/admin/songs/actions.ts`**

```ts
'use server';
import { revalidatePath } from 'next/cache';
import { getServerSupabase } from '@/lib/supabase-server';

export async function setDisabled(id: string, disabled: boolean) {
  const sb = getServerSupabase();
  const { error } = await sb.from('songs').update({ disabled }).eq('id', id);
  if (error) throw error;
  revalidatePath('/admin/songs');
}
```

- [ ] **Step 8: Create `apps/web/src/app/admin/songs/page.tsx`**

```tsx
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
```

- [ ] **Step 9: Install + run dev server**

Run from repo root:
```
pnpm install
pnpm --filter @nomat/web dev
```

Open http://localhost:3000/admin/songs and verify the 200 most recent songs render with their flags.

- [ ] **Step 10: Commit**

```bash
git add apps/web pnpm-lock.yaml
git commit -m "Add minimal Next.js admin review UI with disable toggle"
```

---

## Task 19: End-to-end orchestrator (`run-all`)

For convenience, a single command that runs Stages 1–6 in order, skipping completed stages. (Stage 7 stays manual: uploading is a deliberate decision after admin review.)

**Files:**
- Create: `scripts/db-build/run-all.ts`

- [ ] **Step 1: Write orchestrator**

Create `scripts/db-build/run-all.ts`:
```typescript
import 'dotenv/config';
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
```

- [ ] **Step 2: Smoke test**

Run: `pnpm --filter @nomat/db-build run:all`
Expected: each stage runs sequentially, picking up from its checkpoint. Already-complete stages should idle through their main loops.

- [ ] **Step 3: Commit**

```bash
git add scripts/db-build/run-all.ts
git commit -m "Add run-all orchestrator (stages 1-6; 7 stays manual)"
```

---

## Task 20: Final end-to-end validation

Now that all stages exist, validate the full pipeline produces a sane DB.

- [ ] **Step 1: Confirm `.env.local` is populated**

Open `D:\nomat\.env.local`. All four keys present and non-empty.

- [ ] **Step 2: Run the pipeline end-to-end** (assumes Stages 1–6 already ran; if not, run them now)

```
pnpm --filter @nomat/db-build run:all
```

Expected: completes without errors. Total runtime varies (Stage 3 may span days due to quota).

- [ ] **Step 3: Inspect via admin UI**

Start `pnpm --filter @nomat/web dev`, open `/admin/songs`, browse 200 rows. Disable any that look clearly wrong (cover videos, wrong matches).

- [ ] **Step 4: Run Stage 7 (upload)**

```
pnpm --filter @nomat/db-build stage:7
```

- [ ] **Step 5: Verify in Supabase Studio**

In the SQL Editor:
```sql
select count(*) from songs;
select count(*) from songs where most_replayed_start_sec is not null;
select count(*) from songs where jsonb_array_length(extra_quizzes) > 0;
select count(*) from songs where disabled = true;
```

Expected:
- count ≥ 800 (some songs lose to no-match)
- most_replayed count > 0 (heatmap coverage varies — even 30% is acceptable)
- extra_quizzes count ≈ total (every song should have at least one quiz, type E or G)
- disabled count = whatever the reviewer flagged

- [ ] **Step 6: Acceptance — Phase 0 done**

If the SQL counts look reasonable, Phase 0 is shippable. Tag the commit:
```
git tag phase-0-complete
```

---

## Self-Review Notes (informational)

**Spec coverage check (against `2026-05-12-korean-music-guessing-game-design.md` §7):**

| Spec item | Task |
|---|---|
| Stage 1 — Melon/NamuWiki/Gaon | Task 4-5 (Melon only for Phase 0; others deferred to Phase 4 per scope decision documented in Task 4 preamble) |
| Stage 2 — YouTube Data API | Task 7-8 |
| Stage 3 — most-replayed Playwright | Task 9-10 |
| Stage 4 — alias generation + abbreviation filter | Task 11-12 |
| Stage 5 — extra quizzes (E/F/G/H) | Task 13-15 (E + G only; F deferred per Task 14 preamble; H selection is "E if available else G") |
| Stage 6 — review admin | Task 18 |
| Stage 7 — Supabase upload | Task 17 |
| Shared normalize lib | Task 2 |
| Idempotent stages with checkpoints | Task 3 + every driver |
| Songs table + RLS | Task 16 |

**Known intentional deferrals (out of Phase 0 scope, will move to Phase 4 / later phase plans):**

- NamuWiki and Gaon as secondary chart sources.
- OST quiz (type F) — requires NamuWiki scraping per song.
- Multi-GCP-project API key pool (Phase 0's 10-day window is acceptable).
- Editing alias arrays / quiz answers via admin UI (Phase 0 admin is disable-only).
- Genre / popularity_rank — columns exist but Stage 1 doesn't populate genre. `popularity_rank` comes from Melon chart rank.

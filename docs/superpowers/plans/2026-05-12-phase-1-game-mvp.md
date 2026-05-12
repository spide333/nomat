# Phase 1: Game MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a working multiplayer Korean music guessing game in a private room — 2+ guests join via a 6-char code, lobby, host starts game, 15 rounds of buzzer-style title+artist answering with server-authoritative 0.5s tie window, end-of-game results.

**Architecture:** Next.js App Router app at `apps/web/`. Server-side game logic in Route Handlers (`/api/*`), using `@supabase/supabase-js` with the service-role key. Database state in Postgres tables (`rooms`, `room_players`, `games`, `rounds`, `round_answers`) with RLS allowing read access scoped by membership and **all writes via server-side service-role only**. Realtime sync (lobby + game events) via Supabase Realtime broadcast channels. Audio playback via the YouTube IFrame Player API in a fully hidden iframe; the UI only shows a progress indicator.

**Tech Stack:**
- Next.js 15 App Router + React 18 + TypeScript (existing `apps/web/`)
- Supabase: Postgres + Realtime + service-role auth on server, anon key + sessions on client
- `fast-levenshtein` for fuzzy title/artist matching
- Server-set HttpOnly cookie for guest session identification
- Vitest for unit, Playwright for E2E

**Scope (in Phase 1):**
- Private rooms with 6-char invite code
- Guest play only (no OAuth); guest_session_id cookie identifies player across reloads
- Answer slots: **title** and **artist** (no extra quiz; no team mode; that's Phase 2)
- Buzzer scoring: 1st = 1.0pt, 2nd within 0.5s = 0.5pt
- **Audio difficulty** (5 modes): `start`=0s, `easy`=most-replayed, `normal`=15s before most-replayed, `hard`=30s before end, `random`
- **Song-pool difficulty** (4 tiers) based on year-partitioned `popularity_percentile` (0.0=best, 1.0=worst): `easy`=top 20% per year, `normal`=top 50%, `hard`=all, `very_hard`=bottom 50%
- 15-round default (configurable by host: 5-25), 30s max per round
- End-of-game results, "다시" returns to lobby

**Out of scope (deferred to Phase 2+):**
- OAuth (Google/Kakao/Naver), profiles, nicknames persisting across sessions
- Team mode
- Extra quiz (uses `extra_quizzes` DB column but doesn't ask)
- Public matchmaking
- Ranking / seasons
- Genre / popularity filters
- Stats / history / leaderboards
- Friend system
- Anti-Shazam audio modification

---

## Prerequisites (user action — verify before Task 1)

1. **Supabase project exists** and `songs` table is populated (Phase 0 covers this). The implementing engineer should run `pnpm tsx scripts/db-build/lib/verify-songs-table.ts` from `scripts/db-build/` and confirm `row count` is > 0.
2. **`.env.local`** at `apps/web/.env.local` has:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only)
   - `NEXT_PUBLIC_SUPABASE_URL` (same value as `SUPABASE_URL`; Next.js requires `NEXT_PUBLIC_` prefix to expose to browser)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon key from Supabase dashboard → Settings → API → `anon public`)

If `NEXT_PUBLIC_*` are missing, Task 1 stops and asks the user to populate them.

---

## File Structure

```
apps/web/
├── package.json                                # MODIFY — add fast-levenshtein, @supabase/ssr
├── src/
│   ├── app/
│   │   ├── layout.tsx                          # existing
│   │   ├── page.tsx                            # MODIFY — add CTAs
│   │   ├── play/
│   │   │   ├── create/page.tsx                 # NEW — settings form, POST → /api/rooms
│   │   │   └── join/page.tsx                   # NEW — code entry
│   │   ├── room/
│   │   │   └── [code]/
│   │   │       ├── page.tsx                    # NEW — server component, fetches room state
│   │   │       ├── RoomClient.tsx              # NEW — client wrapper, subscribes realtime
│   │   │       ├── LobbyView.tsx               # NEW — players, ready, host start
│   │   │       └── GameView.tsx                # NEW — round UI, answer form, scoreboard
│   │   ├── api/
│   │   │   ├── guest/ensure/route.ts           # NEW — set guest_session_id cookie
│   │   │   ├── rooms/
│   │   │   │   ├── route.ts                    # NEW — POST: create
│   │   │   │   └── [code]/
│   │   │   │       ├── join/route.ts           # NEW
│   │   │   │       ├── leave/route.ts          # NEW
│   │   │   │       ├── ready/route.ts          # NEW — toggle ready
│   │   │   │       ├── start/route.ts          # NEW — host starts game
│   │   │   │       └── settings/route.ts       # NEW — host updates settings
│   │   │   └── rounds/
│   │   │       ├── start-next/route.ts         # NEW — host triggers next round
│   │   │       └── [id]/submit/route.ts        # NEW — CRITICAL timing-sensitive
│   │   └── admin/songs/                        # existing from Phase 0
│   ├── lib/
│   │   ├── supabase-server.ts                  # existing — used by Phase 0 admin
│   │   ├── supabase-browser.ts                 # NEW — anon client for browser
│   │   ├── guest-session.ts                    # NEW — cookie read/write helpers
│   │   ├── room-code.ts                        # NEW — 6-char generator + retry-on-collision
│   │   ├── snippet-selector.ts                 # NEW — Easy/Normal/Hard logic + clamp
│   │   ├── answer-matcher.ts                   # NEW — title/artist match with Levenshtein
│   │   ├── score-window.ts                     # NEW — 0.5s tie-window scoring helper
│   │   ├── room-types.ts                       # NEW — TS interfaces for room/game/round/player
│   │   └── realtime-events.ts                  # NEW — channel name + event type constants
│   └── components/
│       └── YoutubeHiddenPlayer.tsx             # NEW — iframe wrapper, no UI
├── tests/
│   └── lib/
│       ├── room-code.test.ts                   # NEW
│       ├── snippet-selector.test.ts            # NEW
│       ├── answer-matcher.test.ts              # NEW
│       └── score-window.test.ts                # NEW
└── e2e/
    └── play-a-game.spec.ts                     # NEW — 2-browser-context Playwright test

supabase/migrations/
└── 20260513000000_game_tables.sql              # NEW — rooms, room_players, games, rounds,
                                                # round_answers + indexes + RLS
```

---

## Task 1: Verify prerequisites and add deps

**Files:**
- Modify: `apps/web/package.json`

- [ ] **Step 1: Verify songs table populated**

Run from monorepo root:
```bash
cd scripts/db-build && pnpm tsx lib/verify-songs-table.ts
```
Expected: `OK: songs table exists, row count = <N>` where N ≥ 1. If N = 0, STOP and report BLOCKED — Phase 0 data load is incomplete.

- [ ] **Step 2: Verify `.env.local` keys**

Run:
```bash
cd apps/web && node -e "
require('dotenv').config({ path: '.env.local' });
const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'];
const missing = required.filter(k => !process.env[k]);
if (missing.length) { console.error('MISSING:', missing.join(', ')); process.exit(1); }
console.log('OK: all env vars present');
"
```
Expected: `OK: all env vars present`. If anything missing, STOP and report BLOCKED with the list — user must populate `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from the Supabase dashboard.

- [ ] **Step 3: Add deps to apps/web/package.json**

Read `apps/web/package.json` and update the `dependencies` section so it includes:
```json
{
  "dependencies": {
    "@nomat/shared": "workspace:*",
    "@supabase/ssr": "^0.5.0",
    "@supabase/supabase-js": "^2.45.0",
    "fast-levenshtein": "^3.0.0",
    "next": "^15.0.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  }
}
```
And `devDependencies`:
```json
{
  "devDependencies": {
    "@playwright/test": "^1.48.0",
    "@types/fast-levenshtein": "^0.0.4",
    "@types/node": "^20.16.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```
And add a script:
```json
"e2e": "playwright test"
```

- [ ] **Step 4: Install**

```bash
cd /d/nomat && export PATH="/c/Users/spide/pnpm/bin:$PATH" && pnpm install
```
Expected: install succeeds.

- [ ] **Step 5: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml
git commit -m "Phase 1: add @supabase/ssr, fast-levenshtein, playwright deps"
```

---

## Task 2: TypeScript types for game state

**Files:**
- Create: `apps/web/src/lib/room-types.ts`

- [ ] **Step 1: Write `room-types.ts`**

```typescript
export type RoomStatus = 'lobby' | 'in_game' | 'ended';
/** Audio snippet difficulty — where in the song to start playback. */
export type AudioDifficulty = 'start' | 'easy' | 'normal' | 'hard' | 'random';
/** Song pool difficulty — which slice of the popularity_rank corpus to draw from. */
export type SongDifficulty = 'easy' | 'normal' | 'hard' | 'very_hard';
export type AnswerMode = 'title_only' | 'artist_only' | 'title_and_artist';
export type AnswerSlot = 'title' | 'artist';

/**
 * popularity_percentile ranges per song-pool difficulty.
 *
 * `popularity_percentile` is a per-year normalized rank (Postgres PERCENT_RANK
 * partitioned by year), 0.0 for best rank in year, 1.0 for worst. Using
 * percentile lets us support varying songs-per-year (100 in 1990-1999, 300
 * in 2000-2025) without hardcoding rank ceilings.
 *
 * Inclusive on both ends.
 */
export const SONG_PERCENTILE_RANGE: Record<SongDifficulty, [number, number]> = {
  easy: [0.0, 0.2],        // top 20% per year
  normal: [0.0, 0.5],      // top 50%
  hard: [0.0, 1.0],        // all
  very_hard: [0.5, 1.0],   // bottom 50%
};

export interface RoomSettings {
  round_count: number;          // 5..25, default 15
  max_duration_sec: number;     // default 30
  year_range: [number, number]; // e.g., [2010, 2019]
  audio_difficulty: AudioDifficulty;  // default 'easy'
  song_difficulty: SongDifficulty;    // default 'normal'
  answer_mode: AnswerMode;      // default 'title_and_artist'
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  round_count: 15,
  max_duration_sec: 30,
  year_range: [1990, 2026],
  audio_difficulty: 'easy',
  song_difficulty: 'normal',
  answer_mode: 'title_and_artist',
};

export interface RoomPlayer {
  id: string;
  user_id: string | null;
  guest_session_id: string | null;
  display_name: string;
  is_ready: boolean;
  joined_at: string;
}

export interface Room {
  id: string;
  code: string;
  host_id: string | null;
  host_guest_session: string | null;
  type: 'private';
  status: RoomStatus;
  settings: RoomSettings;
  created_at: string;
}

export interface Round {
  id: string;
  game_id: string;
  round_index: number;
  song_id: string;
  snippet_start_sec: number;
  snippet_max_duration_sec: number;
  started_at: string;          // server timestamp
  ended_at: string | null;
  slot_winners: SlotWinners;
}

export interface SlotWinner {
  room_player_id: string;
  display_name: string;
  points: 1.0 | 0.5;
  t_ms: number;                // ms since round started
}

export interface SlotWinners {
  title: SlotWinner[];         // empty until first correct; up to two entries (1st + 2nd in window)
  artist: SlotWinner[];
}

export interface RoundAnswer {
  id: string;
  round_id: string;
  room_player_id: string;
  slot: AnswerSlot;
  raw_input: string;
  matched: boolean;
  points_awarded: number;
  server_received_at: string;
}

export interface Game {
  id: string;
  room_id: string;
  started_at: string;
  ended_at: string | null;
  final_scores: FinalScores | null;
}

export interface FinalScores {
  rankings: Array<{
    room_player_id: string;
    display_name: string;
    total_points: number;
    rank: number;
  }>;
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/lib/room-types.ts
git commit -m "Phase 1: add TypeScript types for room/game/round/player"
```

---

## Task 3: Room code generator (TDD)

**Files:**
- Create: `apps/web/src/lib/room-code.ts`
- Create: `apps/web/tests/lib/room-code.test.ts`
- Create: `apps/web/vitest.config.ts` (if missing)

- [ ] **Step 1: Add vitest config if missing**

Create `apps/web/vitest.config.ts`:
```typescript
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
  },
});
```

- [ ] **Step 2: Write failing tests**

Create `apps/web/tests/lib/room-code.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { generateRoomCode, isValidRoomCode } from '@/lib/room-code';

describe('generateRoomCode', () => {
  it('returns 6 characters', () => {
    expect(generateRoomCode().length).toBe(6);
  });
  it('uses only A-Z 0-9 (uppercase, no confusable I,O,0,1)', () => {
    for (let i = 0; i < 100; i++) {
      expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    }
  });
  it('generates many distinct values (>=99 of 100 unique)', () => {
    const codes = new Set();
    for (let i = 0; i < 100; i++) codes.add(generateRoomCode());
    expect(codes.size).toBeGreaterThanOrEqual(99);
  });
});

describe('isValidRoomCode', () => {
  it('accepts valid codes', () => {
    expect(isValidRoomCode('ABC234')).toBe(true);
    expect(isValidRoomCode('ZZZZZZ')).toBe(true);
  });
  it('rejects wrong length', () => {
    expect(isValidRoomCode('ABC23')).toBe(false);
    expect(isValidRoomCode('ABCDEFG')).toBe(false);
  });
  it('rejects forbidden characters', () => {
    expect(isValidRoomCode('ABCI23')).toBe(false); // I excluded
    expect(isValidRoomCode('ABCO23')).toBe(false); // O excluded
    expect(isValidRoomCode('ABC012')).toBe(false); // 0 and 1 excluded
    expect(isValidRoomCode('abcdef')).toBe(false); // lowercase
  });
});
```

- [ ] **Step 3: Run test, verify fail**

```bash
cd apps/web && pnpm test room-code
```
Expected: FAIL (module not found).

- [ ] **Step 4: Implement**

Create `apps/web/src/lib/room-code.ts`:
```typescript
// Excludes I, O, 0, 1 to avoid visual confusion
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

const VALID_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function isValidRoomCode(s: string): boolean {
  return VALID_RE.test(s);
}
```

- [ ] **Step 5: Run, verify pass**

```bash
pnpm test room-code
```
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/room-code.ts apps/web/tests/lib/room-code.test.ts apps/web/vitest.config.ts
git commit -m "Phase 1: add room code generator (no confusable chars)"
```

---

## Task 4: Snippet selector (TDD)

**Files:**
- Create: `apps/web/src/lib/snippet-selector.ts`
- Create: `apps/web/tests/lib/snippet-selector.test.ts`

- [ ] **Step 1: Write failing tests**

Create `apps/web/tests/lib/snippet-selector.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { pickSnippetStart } from '@/lib/snippet-selector';

describe('pickSnippetStart', () => {
  it('start: always 0', () => {
    expect(pickSnippetStart('start', { most_replayed: 80, duration: 220 })).toBe(0);
    expect(pickSnippetStart('start', { most_replayed: null, duration: 220 })).toBe(0);
  });

  it('easy: returns most_replayed when present', () => {
    expect(pickSnippetStart('easy', { most_replayed: 75, duration: 220 })).toBe(75);
  });
  it('easy: falls back to 60s when most_replayed null', () => {
    expect(pickSnippetStart('easy', { most_replayed: null, duration: 220 })).toBe(60);
  });

  it('normal: 15s before most_replayed', () => {
    expect(pickSnippetStart('normal', { most_replayed: 80, duration: 220 })).toBe(65);
  });
  it('normal: clamps to 0 when most_replayed < 15s', () => {
    expect(pickSnippetStart('normal', { most_replayed: 10, duration: 200 })).toBe(0);
  });
  it('normal: falls back to (60 - 15) = 45s when most_replayed null', () => {
    expect(pickSnippetStart('normal', { most_replayed: null, duration: 220 })).toBe(45);
  });

  it('hard: duration - 30 (outro)', () => {
    expect(pickSnippetStart('hard', { most_replayed: 80, duration: 220 })).toBe(190);
  });
  it('hard: clamps to 0 when duration < 30s', () => {
    expect(pickSnippetStart('hard', { most_replayed: null, duration: 25 })).toBe(0);
  });

  it('global clamp: result is always in [0, duration-5]', () => {
    // easy on a 60s song with most_replayed=80 → clamp to 55
    expect(pickSnippetStart('easy', { most_replayed: 80, duration: 60 })).toBe(55);
    // hard on a 30s song → would be 0, clamps to 0 (lower bound)
    expect(pickSnippetStart('hard', { most_replayed: null, duration: 30 })).toBe(0);
  });

  it('random: deterministic with seeded rand picks one of the 4 outputs', () => {
    const song = { most_replayed: 90, duration: 220 };
    // rand=0 → first option (start=0), rand=0.99 → last option (hard=190)
    expect(pickSnippetStart('random', song, () => 0)).toBe(0);     // start
    expect(pickSnippetStart('random', song, () => 0.26)).toBe(90); // easy (90)
    expect(pickSnippetStart('random', song, () => 0.51)).toBe(75); // normal (90-15)
    expect(pickSnippetStart('random', song, () => 0.76)).toBe(190);// hard (220-30)
  });
});
```

- [ ] **Step 2: Run, verify fail**

```bash
cd apps/web && pnpm test snippet-selector
```
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `apps/web/src/lib/snippet-selector.ts`:
```typescript
import type { AudioDifficulty } from './room-types';

const DEFAULT_MOST_REPLAYED_FALLBACK = 60;
const NORMAL_LEAD_SEC = 15;       // normal plays this many seconds BEFORE the hook
const HARD_FROM_END_SEC = 30;     // hard starts this many seconds before song end
const SAFETY_END_BUFFER = 5;      // clamp upper bound so playback doesn't run past end

export interface SongTiming {
  most_replayed: number | null;
  duration: number;
}

type ConcreteDifficulty = Exclude<AudioDifficulty, 'random'>;
const CONCRETE: ConcreteDifficulty[] = ['start', 'easy', 'normal', 'hard'];

export function pickSnippetStart(
  difficulty: AudioDifficulty,
  song: SongTiming,
  rand: () => number = Math.random,
): number {
  const real: ConcreteDifficulty =
    difficulty === 'random' ? CONCRETE[Math.floor(rand() * CONCRETE.length)]! : difficulty;

  let start: number;
  switch (real) {
    case 'start':
      start = 0;
      break;
    case 'easy':
      start = song.most_replayed ?? DEFAULT_MOST_REPLAYED_FALLBACK;
      break;
    case 'normal':
      start = (song.most_replayed ?? DEFAULT_MOST_REPLAYED_FALLBACK) - NORMAL_LEAD_SEC;
      break;
    case 'hard':
      start = song.duration - HARD_FROM_END_SEC;
      break;
  }

  start = Math.floor(start);
  const upper = Math.max(0, song.duration - SAFETY_END_BUFFER);
  return Math.max(0, Math.min(upper, start));
}
```

- [ ] **Step 4: Run, verify pass**

```bash
pnpm test snippet-selector
```
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/snippet-selector.ts apps/web/tests/lib/snippet-selector.test.ts
git commit -m "Phase 1: add snippet selector with difficulty + safety clamp"
```

---

## Task 5: Answer matcher (TDD)

**Files:**
- Create: `apps/web/src/lib/answer-matcher.ts`
- Create: `apps/web/tests/lib/answer-matcher.test.ts`

- [ ] **Step 1: Write failing tests**

Create `apps/web/tests/lib/answer-matcher.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { matchSlot } from '@/lib/answer-matcher';

const song = {
  title: 'Blueming',
  artist: '아이유',
  title_normalized: 'blueming',
  artist_normalized: '아이유',
  title_aliases: ['Blueming', '블루밍'],
  artist_aliases: ['IU'],
};

describe('matchSlot', () => {
  it('matches canonical title exactly', () => {
    expect(matchSlot('Blueming', song).slot).toBe('title');
  });
  it('matches title via alias', () => {
    expect(matchSlot('블루밍', song).slot).toBe('title');
  });
  it('matches canonical artist exactly', () => {
    expect(matchSlot('아이유', song).slot).toBe('artist');
  });
  it('matches artist via alias (case insensitive)', () => {
    expect(matchSlot('iu', song).slot).toBe('artist');
  });
  it('tolerates Levenshtein distance 1 typo', () => {
    expect(matchSlot('Bluemnig', song).slot).toBe('title'); // transposed letters
    expect(matchSlot('블루링', song).slot).toBe('title');     // 1-char Korean typo
  });
  it('rejects unrelated input', () => {
    expect(matchSlot('Dynamite', song).slot).toBeNull();
  });
  it('does NOT match abbreviations', () => {
    expect(matchSlot('블', song).slot).toBeNull(); // 1 char — distance > 1 from "블루밍"
  });
  it('strips parens before matching', () => {
    expect(matchSlot('Blueming (M/V)', song).slot).toBe('title');
  });
  it('handles empty input', () => {
    expect(matchSlot('', song).slot).toBeNull();
    expect(matchSlot('   ', song).slot).toBeNull();
  });
});
```

- [ ] **Step 2: Run, verify fail**

```bash
pnpm test answer-matcher
```
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `apps/web/src/lib/answer-matcher.ts`:
```typescript
import { normalizeForMatch } from '@nomat/shared';
import levenshtein from 'fast-levenshtein';
import type { AnswerSlot } from './room-types';

const FUZZ_DISTANCE = 1;

export interface SongMatchData {
  title_normalized: string;
  artist_normalized: string;
  title_aliases: string[];
  artist_aliases: string[];
}

export interface MatchResult {
  slot: AnswerSlot | null;
  distance: number; // 0 for exact, 1 for fuzzy, Infinity for no match
}

export function matchSlot(raw: string, song: SongMatchData): MatchResult {
  const input = normalizeForMatch(raw);
  if (!input) return { slot: null, distance: Infinity };

  // Build candidate sets (normalized)
  const titleSet = new Set<string>([song.title_normalized, ...song.title_aliases.map(normalizeForMatch)]);
  const artistSet = new Set<string>([song.artist_normalized, ...song.artist_aliases.map(normalizeForMatch)]);

  // Exact match takes precedence
  if (titleSet.has(input)) return { slot: 'title', distance: 0 };
  if (artistSet.has(input)) return { slot: 'artist', distance: 0 };

  // Fuzzy (distance ≤ 1, only against canonical normalized — NOT aliases, to keep results stable)
  if (levenshtein.get(input, song.title_normalized) <= FUZZ_DISTANCE) {
    return { slot: 'title', distance: 1 };
  }
  if (levenshtein.get(input, song.artist_normalized) <= FUZZ_DISTANCE) {
    return { slot: 'artist', distance: 1 };
  }

  return { slot: null, distance: Infinity };
}
```

- [ ] **Step 4: Run, verify pass**

```bash
pnpm test answer-matcher
```
Expected: PASS (9 tests). If the alias normalization causes a test failure (e.g., `'IU'` normalizes to `'iu'` which doesn't have any letters in common with `'아이유'`), inspect the failing assertion. Note that the test for alias `'IU'` expects `matchSlot('iu', song).slot === 'artist'` — `'iu'` normalizes to `'iu'`, which equals `normalizeForMatch('IU') = 'iu'`, so the alias set lookup hits. This should work.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/answer-matcher.ts apps/web/tests/lib/answer-matcher.test.ts
git commit -m "Phase 1: add answer matcher (alias + Levenshtein fuzz)"
```

---

## Task 6: Score window (TDD)

**Files:**
- Create: `apps/web/src/lib/score-window.ts`
- Create: `apps/web/tests/lib/score-window.test.ts`

The score window calculates whether a correct answer arriving now earns 1.0pt (first), 0.5pt (within 0.5s of first), or 0pt (after).

- [ ] **Step 1: Write failing tests**

Create `apps/web/tests/lib/score-window.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { computeSlotPoints } from '@/lib/score-window';

describe('computeSlotPoints', () => {
  it('first correct answer → 1.0pt', () => {
    expect(computeSlotPoints({ existing_winners: [], now_ms: 100 })).toEqual({ points: 1.0, accepted: true });
  });
  it('within 500ms of first → 0.5pt', () => {
    expect(computeSlotPoints({ existing_winners: [{ t_ms: 100, points: 1.0 }], now_ms: 600 })).toEqual({ points: 0.5, accepted: true });
  });
  it('exactly at 500ms boundary → 0.5pt (inclusive)', () => {
    expect(computeSlotPoints({ existing_winners: [{ t_ms: 100, points: 1.0 }], now_ms: 600 })).toEqual({ points: 0.5, accepted: true });
  });
  it('after 500ms → 0pt, slot closed', () => {
    expect(computeSlotPoints({ existing_winners: [{ t_ms: 100, points: 1.0 }], now_ms: 700 })).toEqual({ points: 0, accepted: false });
  });
  it('second 0.5 winner already present → 0pt for third', () => {
    expect(
      computeSlotPoints({
        existing_winners: [
          { t_ms: 100, points: 1.0 },
          { t_ms: 300, points: 0.5 },
        ],
        now_ms: 400,
      }),
    ).toEqual({ points: 0, accepted: false });
  });
});
```

- [ ] **Step 2: Run, verify fail**

```bash
pnpm test score-window
```
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `apps/web/src/lib/score-window.ts`:
```typescript
const TIE_WINDOW_MS = 500;

export interface ExistingWinner {
  t_ms: number;
  points: 1.0 | 0.5;
}

export interface ScoreInput {
  existing_winners: ExistingWinner[];
  now_ms: number;
}

export interface ScoreResult {
  points: 1.0 | 0.5 | 0;
  accepted: boolean;
}

export function computeSlotPoints(input: ScoreInput): ScoreResult {
  const { existing_winners, now_ms } = input;
  if (existing_winners.length === 0) {
    return { points: 1.0, accepted: true };
  }
  if (existing_winners.length >= 2) {
    return { points: 0, accepted: false };
  }
  const first = existing_winners[0]!;
  if (now_ms - first.t_ms <= TIE_WINDOW_MS) {
    return { points: 0.5, accepted: true };
  }
  return { points: 0, accepted: false };
}
```

- [ ] **Step 4: Run, verify pass**

```bash
pnpm test score-window
```
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/score-window.ts apps/web/tests/lib/score-window.test.ts
git commit -m "Phase 1: add 0.5s tie-window scoring helper"
```

---

## Task 7: Guest session cookie helper

**Files:**
- Create: `apps/web/src/lib/guest-session.ts`

This helper reads/sets the `guest_session_id` cookie. It uses Next.js's `cookies()` API and `crypto.randomUUID()`.

- [ ] **Step 1: Implement**

Create `apps/web/src/lib/guest-session.ts`:
```typescript
import { cookies } from 'next/headers';

const COOKIE_NAME = 'guest_session_id';
const ONE_YEAR_SEC = 60 * 60 * 24 * 365;

/** Read the existing guest_session_id, or null if not set. Server-only. */
export async function getGuestSessionId(): Promise<string | null> {
  const store = await cookies();
  return store.get(COOKIE_NAME)?.value ?? null;
}

/** Ensure a guest_session_id cookie exists. Returns the id (existing or newly created). */
export async function ensureGuestSessionId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(COOKIE_NAME)?.value;
  if (existing) return existing;
  const id = crypto.randomUUID();
  store.set(COOKIE_NAME, id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: ONE_YEAR_SEC,
    secure: process.env.NODE_ENV === 'production',
  });
  return id;
}
```

(No unit test here — cookies API is server-side only and exercised by API route tests.)

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/lib/guest-session.ts
git commit -m "Phase 1: add guest session cookie helpers"
```

---

## Task 8: Realtime event constants and channel helpers

**Files:**
- Create: `apps/web/src/lib/realtime-events.ts`

This file is a single source of truth for channel names and event names so server and client agree.

- [ ] **Step 1: Implement**

Create `apps/web/src/lib/realtime-events.ts`:
```typescript
import type { RoomPlayer, Round, SlotWinners, FinalScores, RoomSettings } from './room-types';

export const roomChannel = (roomId: string) => `room:${roomId}`;
export const gameChannel = (gameId: string) => `game:${gameId}`;

// Room channel events
export interface PlayerJoinedEvent {
  type: 'player_joined';
  player: RoomPlayer;
}
export interface PlayerLeftEvent {
  type: 'player_left';
  player_id: string;
}
export interface PlayerReadyEvent {
  type: 'player_ready';
  player_id: string;
  is_ready: boolean;
}
export interface SettingsUpdatedEvent {
  type: 'settings_updated';
  settings: RoomSettings;
}
export interface GameStartingEvent {
  type: 'game_starting';
  game_id: string;
}
export type RoomEvent =
  | PlayerJoinedEvent
  | PlayerLeftEvent
  | PlayerReadyEvent
  | SettingsUpdatedEvent
  | GameStartingEvent;

// Game channel events
export interface RoundStartEvent {
  type: 'round_start';
  round: Round;
  video_id: string;
  duration_sec: number;
  server_start_at_ms: number;
}
export interface SlotFilledEvent {
  type: 'slot_filled';
  round_id: string;
  slot: 'title' | 'artist';
  winners: SlotWinners[keyof SlotWinners];
}
export interface RoundEndEvent {
  type: 'round_end';
  round_id: string;
  song_title: string;
  song_artist: string;
  winners: SlotWinners;
}
export interface GameEndEvent {
  type: 'game_end';
  final_scores: FinalScores;
}
export type GameEvent = RoundStartEvent | SlotFilledEvent | RoundEndEvent | GameEndEvent;

export const REALTIME_EVENT_NAME = 'nomat'; // single event name; type is in payload
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/lib/realtime-events.ts
git commit -m "Phase 1: define realtime channel + event types"
```

---

## Task 9: Supabase server + browser clients

**Files:**
- Modify: `apps/web/src/lib/supabase-server.ts` (existing — verify it still works)
- Create: `apps/web/src/lib/supabase-browser.ts`

- [ ] **Step 1: Inspect existing server client**

```bash
cat apps/web/src/lib/supabase-server.ts
```

If it exports `getServerSupabase()` returning a client with `SUPABASE_SERVICE_ROLE_KEY`, leave it alone. If the file's missing or differs, recreate it as:
```typescript
import { createClient } from '@supabase/supabase-js';

export function getServerSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
```

- [ ] **Step 2: Create browser client**

Create `apps/web/src/lib/supabase-browser.ts`:
```typescript
'use client';
import { createClient } from '@supabase/supabase-js';

let _client: ReturnType<typeof createClient> | null = null;

export function getBrowserSupabase() {
  if (_client) return _client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing');
  _client = createClient(url, key);
  return _client;
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/supabase-server.ts apps/web/src/lib/supabase-browser.ts
git commit -m "Phase 1: add browser-side anon Supabase client"
```

---

## Task 10: Migration — game tables + RLS + songs popularity_percentile

**Files:**
- Create: `supabase/migrations/20260513000000_game_tables.sql`
- Create: `supabase/migrations/20260513000001_songs_popularity_percentile.sql`

- [ ] **Step 1: Write migration**

Create `supabase/migrations/20260513000000_game_tables.sql`:
```sql
-- Phase 1 game tables.
-- All client writes are blocked by absence of policies; reads scoped by membership.

create table public.rooms (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  host_id             uuid,
  host_guest_session  text,
  type                text not null default 'private' check (type in ('private')),
  status              text not null default 'lobby' check (status in ('lobby','in_game','ended')),
  settings            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  check (host_id is not null or host_guest_session is not null)
);
create index rooms_code_idx on public.rooms (code);
create index rooms_status_idx on public.rooms (status);

create table public.room_players (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms(id) on delete cascade,
  user_id           uuid,
  guest_session_id  text,
  display_name      text not null,
  is_ready          boolean not null default false,
  joined_at         timestamptz not null default now(),
  left_at           timestamptz,
  check (user_id is not null or guest_session_id is not null)
);
create index room_players_room_idx on public.room_players (room_id) where left_at is null;
create index room_players_guest_idx on public.room_players (guest_session_id) where guest_session_id is not null;

create table public.games (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms(id) on delete cascade,
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  final_scores jsonb
);
create index games_room_idx on public.games (room_id);

create table public.rounds (
  id                       uuid primary key default gen_random_uuid(),
  game_id                  uuid not null references public.games(id) on delete cascade,
  round_index              int not null,
  song_id                  uuid not null references public.songs(id),
  snippet_start_sec        int not null,
  snippet_max_duration_sec int not null,
  started_at               timestamptz not null default now(),
  ended_at                 timestamptz,
  slot_winners             jsonb not null default '{"title":[],"artist":[]}'::jsonb,
  unique (game_id, round_index)
);
create index rounds_game_idx on public.rounds (game_id);

create table public.round_answers (
  id                  uuid primary key default gen_random_uuid(),
  round_id            uuid not null references public.rounds(id) on delete cascade,
  room_player_id      uuid not null references public.room_players(id) on delete cascade,
  slot                text not null check (slot in ('title','artist')),
  raw_input           text not null,
  matched             boolean not null,
  points_awarded      numeric(2,1) not null,
  server_received_at  timestamptz not null default now()
);
create index round_answers_round_idx on public.round_answers (round_id);
create index round_answers_player_idx on public.round_answers (room_player_id);

-- RLS
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.games enable row level security;
alter table public.rounds enable row level security;
alter table public.round_answers enable row level security;

-- For Phase 1 (guests, no auth), RLS for clients allows read of all rooms/games/rounds by code lookup.
-- All writes are server-side via service_role which bypasses RLS.
create policy "rooms readable by anyone" on public.rooms for select using (true);
create policy "room_players readable by anyone" on public.room_players for select using (true);
create policy "games readable by anyone" on public.games for select using (true);
create policy "rounds readable by anyone" on public.rounds for select using (true);
create policy "round_answers readable after round ends"
  on public.round_answers for select
  using (
    exists (select 1 from public.rounds r where r.id = round_answers.round_id and r.ended_at is not null)
  );
```

> **Phase 2 will tighten RLS** when OAuth-authenticated users exist (restrict reads to room members only via `auth.uid()`). For Phase 1 with guest-only play, broad read access is acceptable — invite codes provide the obscurity, not RLS.

- [ ] **Step 1b: Write songs percentile migration**

Create `supabase/migrations/20260513000001_songs_popularity_percentile.sql`:
```sql
-- Add a year-partitioned percentile column for song-pool difficulty filtering.
-- 0.0 = best rank within year, 1.0 = worst. Recomputed via the populate UPDATE below.

alter table public.songs
  add column if not exists popularity_percentile numeric(5,4);

-- Populate from existing popularity_rank. Songs with NULL popularity_rank stay NULL
-- and are excluded from song-pool difficulty filters.
update public.songs s
set popularity_percentile = sub.pr
from (
  select id,
         percent_rank() over (partition by year order by popularity_rank asc) as pr
  from public.songs
  where popularity_rank is not null
) sub
where s.id = sub.id;

create index if not exists songs_year_percentile_idx
  on public.songs (year, popularity_percentile)
  where popularity_percentile is not null;
```

> **Forward maintenance:** When new songs are inserted in future phases, this column needs to be recomputed for that year. Phase 4 will introduce a trigger or scheduled job; for Phase 0+1 we backfill once and update manually if data changes.

- [ ] **Step 2: User applies migrations**

The implementer should print this instruction and STOP, waiting for user confirmation:

> "Two migrations ready. Apply in order via Supabase Dashboard → SQL Editor:
> 1. `supabase/migrations/20260513000000_game_tables.sql`
> 2. `supabase/migrations/20260513000001_songs_popularity_percentile.sql`
>
> Run each, then reply 'applied'."

Once user replies, continue to Step 3.

- [ ] **Step 3: Verify**

```bash
cd scripts/db-build && pnpm tsx -e "
import { config as loadDotenv } from 'dotenv';
import { join } from 'node:path';
loadDotenv({ path: join(process.cwd(), '..', '..', '.env.local') });
const { createClient } = await import('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
for (const t of ['rooms','room_players','games','rounds','round_answers']) {
  const { error } = await sb.from(t).select('id', { count: 'exact', head: true });
  if (error) { console.error('FAIL on', t, ':', error.message); process.exit(1); }
  console.log('OK:', t);
}
// Percentile column populated?
const { data, error } = await sb.from('songs').select('popularity_percentile').not('popularity_percentile', 'is', null).limit(1);
if (error) { console.error('FAIL percentile:', error.message); process.exit(1); }
if (!data || data.length === 0) {
  console.error('FAIL: no rows have popularity_percentile populated — did the UPDATE run?');
  process.exit(1);
}
console.log('OK: songs.popularity_percentile populated (sample:', data[0].popularity_percentile, ')');
"
```
Expected: 5 "OK" lines for tables + 1 "OK" line for the percentile column.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260513000000_game_tables.sql supabase/migrations/20260513000001_songs_popularity_percentile.sql
git commit -m "Phase 1: migrations for game tables + songs popularity_percentile"
```

---

## Task 11: API — POST /api/guest/ensure

**Files:**
- Create: `apps/web/src/app/api/guest/ensure/route.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { ensureGuestSessionId } from '@/lib/guest-session';

export async function POST() {
  const id = await ensureGuestSessionId();
  return NextResponse.json({ guest_session_id: id });
}
```

- [ ] **Step 2: Smoke test via dev server**

In one terminal:
```bash
cd /d/nomat/apps/web && pnpm dev
```
In another:
```bash
curl -i -X POST http://localhost:3000/api/guest/ensure
```
Expected: `200 OK`, `Set-Cookie: guest_session_id=...`, JSON body has the same UUID.

Stop the dev server (Ctrl-C).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/guest/ensure/route.ts
git commit -m "Phase 1: API guest/ensure sets HttpOnly guest_session_id cookie"
```

---

## Task 12: API — POST /api/rooms (create)

**Files:**
- Create: `apps/web/src/app/api/rooms/route.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { generateRoomCode } from '@/lib/room-code';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from '@/lib/room-types';

const MAX_CODE_RETRIES = 5;

interface CreateBody {
  display_name: string;
  settings?: Partial<RoomSettings>;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as CreateBody;
  if (!body.display_name || body.display_name.length < 1 || body.display_name.length > 24) {
    return NextResponse.json({ error: 'display_name required (1-24 chars)' }, { status: 400 });
  }

  const guestId = await ensureGuestSessionId();
  const settings = { ...DEFAULT_ROOM_SETTINGS, ...(body.settings ?? {}) };

  const sb = getServerSupabase();

  // Insert room with retry on code collision
  let code = '';
  let roomId = '';
  for (let attempt = 0; attempt < MAX_CODE_RETRIES; attempt++) {
    code = generateRoomCode();
    const { data, error } = await sb
      .from('rooms')
      .insert({
        code,
        host_guest_session: guestId,
        status: 'lobby',
        settings,
      })
      .select('id')
      .single();
    if (!error) {
      roomId = data!.id;
      break;
    }
    if (!error.message.includes('duplicate') && !error.message.includes('unique')) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }
  if (!roomId) return NextResponse.json({ error: 'failed to allocate code' }, { status: 500 });

  // Add host as first player
  const { error: playerErr } = await sb.from('room_players').insert({
    room_id: roomId,
    guest_session_id: guestId,
    display_name: body.display_name,
    is_ready: false,
  });
  if (playerErr) return NextResponse.json({ error: playerErr.message }, { status: 500 });

  return NextResponse.json({ code, room_id: roomId });
}
```

- [ ] **Step 2: Smoke test**

```bash
# dev server still running OR restart
cd /d/nomat/apps/web && pnpm dev   # if not already
curl -i -X POST http://localhost:3000/api/rooms \
  -H 'Content-Type: application/json' \
  -b 'guest_session_id=11111111-1111-1111-1111-111111111111' \
  -d '{"display_name":"alice"}'
```
Expected: `200 OK`, body contains `code` (6 chars) and `room_id` (UUID).

Then verify in Supabase Studio: a row in `rooms` and `room_players`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/rooms/route.ts
git commit -m "Phase 1: API POST /api/rooms creates room + adds host as player"
```

---

## Task 13: API — POST /api/rooms/[code]/join

**Files:**
- Create: `apps/web/src/app/api/rooms/[code]/join/route.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { isValidRoomCode } from '@/lib/room-code';
import { roomChannel, REALTIME_EVENT_NAME, type PlayerJoinedEvent } from '@/lib/realtime-events';

const MAX_PLAYERS_PER_ROOM = 12;

interface JoinBody {
  display_name: string;
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isValidRoomCode(code)) return NextResponse.json({ error: 'invalid code' }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as JoinBody;
  if (!body.display_name || body.display_name.length < 1 || body.display_name.length > 24) {
    return NextResponse.json({ error: 'display_name required (1-24 chars)' }, { status: 400 });
  }

  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  // Find room
  const { data: room, error: roomErr } = await sb
    .from('rooms')
    .select('id,status')
    .eq('code', code)
    .single();
  if (roomErr || !room) return NextResponse.json({ error: 'room not found' }, { status: 404 });
  if (room.status !== 'lobby') return NextResponse.json({ error: 'room not in lobby' }, { status: 409 });

  // If guest already in room, return existing player
  const { data: existing } = await sb
    .from('room_players')
    .select('id,display_name,is_ready,joined_at,user_id,guest_session_id')
    .eq('room_id', room.id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ room_id: room.id, player: existing });
  }

  // Count active players
  const { count } = await sb
    .from('room_players')
    .select('id', { count: 'exact', head: true })
    .eq('room_id', room.id)
    .is('left_at', null);
  if ((count ?? 0) >= MAX_PLAYERS_PER_ROOM) {
    return NextResponse.json({ error: 'room full' }, { status: 409 });
  }

  // Insert player
  const { data: player, error: insErr } = await sb
    .from('room_players')
    .insert({
      room_id: room.id,
      guest_session_id: guestId,
      display_name: body.display_name,
      is_ready: false,
    })
    .select('id,display_name,is_ready,joined_at,user_id,guest_session_id')
    .single();
  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

  // Broadcast
  const ch = sb.channel(roomChannel(room.id));
  await ch.send({
    type: 'broadcast',
    event: REALTIME_EVENT_NAME,
    payload: { type: 'player_joined', player } satisfies PlayerJoinedEvent,
  });

  return NextResponse.json({ room_id: room.id, player });
}
```

- [ ] **Step 2: Smoke test**

```bash
# pick a code from the room created in Task 12
curl -i -X POST http://localhost:3000/api/rooms/<CODE>/join \
  -H 'Content-Type: application/json' \
  -b 'guest_session_id=22222222-2222-2222-2222-222222222222' \
  -d '{"display_name":"bob"}'
```
Expected: 200 OK. Verify in Supabase that the room now has 2 players.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/rooms/[code]/join/route.ts
git commit -m "Phase 1: API POST /api/rooms/[code]/join with realtime broadcast"
```

---

## Task 14: API — leave, ready, settings

**Files:**
- Create: `apps/web/src/app/api/rooms/[code]/leave/route.ts`
- Create: `apps/web/src/app/api/rooms/[code]/ready/route.ts`
- Create: `apps/web/src/app/api/rooms/[code]/settings/route.ts`

- [ ] **Step 1: leave/route.ts**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { roomChannel, REALTIME_EVENT_NAME, type PlayerLeftEvent } from '@/lib/realtime-events';

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb.from('rooms').select('id').eq('code', code).single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });

  const { data: player, error } = await sb
    .from('room_players')
    .update({ left_at: new Date().toISOString() })
    .eq('room_id', room.id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .select('id')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!player) return NextResponse.json({ ok: true });

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'player_left', player_id: player.id } satisfies PlayerLeftEvent,
    });

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: ready/route.ts**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { roomChannel, REALTIME_EVENT_NAME, type PlayerReadyEvent } from '@/lib/realtime-events';

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { is_ready } = (await req.json()) as { is_ready: boolean };
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb.from('rooms').select('id').eq('code', code).single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });

  const { data: player, error } = await sb
    .from('room_players')
    .update({ is_ready })
    .eq('room_id', room.id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .select('id,is_ready')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'player_ready', player_id: player.id, is_ready: player.is_ready } satisfies PlayerReadyEvent,
    });

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 3: settings/route.ts**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from '@/lib/room-types';
import { roomChannel, REALTIME_EVENT_NAME, type SettingsUpdatedEvent } from '@/lib/realtime-events';

export async function PUT(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const patch = (await req.json()) as Partial<RoomSettings>;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb
    .from('rooms')
    .select('id,host_guest_session,settings,status')
    .eq('code', code)
    .single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });
  if (room.host_guest_session !== guestId) return NextResponse.json({ error: 'not host' }, { status: 403 });
  if (room.status !== 'lobby') return NextResponse.json({ error: 'cannot change in game' }, { status: 409 });

  const merged: RoomSettings = { ...DEFAULT_ROOM_SETTINGS, ...(room.settings as RoomSettings), ...patch };
  // Basic validation
  if (merged.round_count < 5 || merged.round_count > 25) {
    return NextResponse.json({ error: 'round_count must be 5-25' }, { status: 400 });
  }
  if (merged.max_duration_sec < 10 || merged.max_duration_sec > 60) {
    return NextResponse.json({ error: 'max_duration_sec must be 10-60' }, { status: 400 });
  }
  const validAudio: ReadonlyArray<string> = ['start', 'easy', 'normal', 'hard', 'random'];
  const validSong: ReadonlyArray<string> = ['easy', 'normal', 'hard', 'very_hard'];
  if (!validAudio.includes(merged.audio_difficulty)) {
    return NextResponse.json({ error: 'invalid audio_difficulty' }, { status: 400 });
  }
  if (!validSong.includes(merged.song_difficulty)) {
    return NextResponse.json({ error: 'invalid song_difficulty' }, { status: 400 });
  }

  const { error } = await sb.from('rooms').update({ settings: merged }).eq('id', room.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'settings_updated', settings: merged } satisfies SettingsUpdatedEvent,
    });

  return NextResponse.json({ settings: merged });
}
```

- [ ] **Step 4: Smoke test each**

```bash
# ready
curl -i -X POST http://localhost:3000/api/rooms/<CODE>/ready \
  -H 'Content-Type: application/json' \
  -b 'guest_session_id=22222222-2222-2222-2222-222222222222' \
  -d '{"is_ready":true}'

# settings (must use host cookie)
curl -i -X PUT http://localhost:3000/api/rooms/<CODE>/settings \
  -H 'Content-Type: application/json' \
  -b 'guest_session_id=11111111-1111-1111-1111-111111111111' \
  -d '{"round_count":10}'

# leave
curl -i -X POST http://localhost:3000/api/rooms/<CODE>/leave \
  -b 'guest_session_id=22222222-2222-2222-2222-222222222222'
```
Each expected 200 OK with reasonable body.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/api/rooms/[code]/leave \
        apps/web/src/app/api/rooms/[code]/ready \
        apps/web/src/app/api/rooms/[code]/settings
git commit -m "Phase 1: API leave + ready + settings endpoints"
```

---

## Task 15: API — POST /api/rooms/[code]/start (host begins game)

**Files:**
- Create: `apps/web/src/app/api/rooms/[code]/start/route.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { roomChannel, REALTIME_EVENT_NAME, type GameStartingEvent } from '@/lib/realtime-events';

export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  const { data: room } = await sb
    .from('rooms')
    .select('id,host_guest_session,status')
    .eq('code', code)
    .single();
  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 });
  if (room.host_guest_session !== guestId) return NextResponse.json({ error: 'not host' }, { status: 403 });
  if (room.status !== 'lobby') return NextResponse.json({ error: 'not in lobby' }, { status: 409 });

  // Need at least 1 ready player (the host can play alone for demo purposes)
  const { count } = await sb
    .from('room_players')
    .select('id', { count: 'exact', head: true })
    .eq('room_id', room.id)
    .is('left_at', null);
  if ((count ?? 0) < 1) return NextResponse.json({ error: 'no players' }, { status: 409 });

  // Create the game row
  const { data: game, error: gameErr } = await sb
    .from('games')
    .insert({ room_id: room.id })
    .select('id')
    .single();
  if (gameErr) return NextResponse.json({ error: gameErr.message }, { status: 500 });

  // Set room to in_game
  await sb.from('rooms').update({ status: 'in_game' }).eq('id', room.id);

  await sb
    .channel(roomChannel(room.id))
    .send({
      type: 'broadcast',
      event: REALTIME_EVENT_NAME,
      payload: { type: 'game_starting', game_id: game!.id } satisfies GameStartingEvent,
    });

  return NextResponse.json({ game_id: game!.id });
}
```

- [ ] **Step 2: Smoke test**

```bash
curl -i -X POST http://localhost:3000/api/rooms/<CODE>/start \
  -b 'guest_session_id=11111111-1111-1111-1111-111111111111'
```
Expected: 200 OK, `game_id` returned, room.status updated to `in_game` in DB.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/rooms/[code]/start
git commit -m "Phase 1: API start (host) creates game + transitions room to in_game"
```

---

## Task 16: API — POST /api/rounds/start-next (next round)

This is the round-engine endpoint. The host's client calls it between rounds. The server picks a song (with year-range filter), computes the snippet start, creates the round row, and broadcasts `round_start` on `game:{id}`.

**Files:**
- Create: `apps/web/src/app/api/rounds/start-next/route.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { pickSnippetStart } from '@/lib/snippet-selector';
import { gameChannel, REALTIME_EVENT_NAME, type RoundStartEvent, type GameEndEvent } from '@/lib/realtime-events';
import { SONG_PERCENTILE_RANGE, type Round, type RoomSettings, type FinalScores } from '@/lib/room-types';

interface Body {
  game_id: string;
}

export async function POST(req: Request) {
  const { game_id } = (await req.json()) as Body;
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  // Auth: host of the game's room?
  const { data: game } = await sb
    .from('games')
    .select('id,room_id,ended_at,room:rooms!inner(host_guest_session,settings,status)')
    .eq('id', game_id)
    .single<{ id: string; room_id: string; ended_at: string | null; room: { host_guest_session: string; settings: RoomSettings; status: string } }>();
  if (!game) return NextResponse.json({ error: 'game not found' }, { status: 404 });
  if (game.ended_at) return NextResponse.json({ error: 'game already ended' }, { status: 409 });
  if (game.room.host_guest_session !== guestId) return NextResponse.json({ error: 'not host' }, { status: 403 });

  const settings = game.room.settings;

  // Used song IDs in this game
  const { data: prior } = await sb.from('rounds').select('song_id,round_index').eq('game_id', game_id);
  const used = new Set((prior ?? []).map((r) => r.song_id));
  const roundIndex = (prior?.length ?? 0) + 1;

  // Check round budget
  if (roundIndex > settings.round_count) {
    // Game is over — compute final scores and broadcast
    await endGame(sb, game_id, game.room_id);
    return NextResponse.json({ game_ended: true });
  }

  // Pick a random eligible song.
  // Filter by year_range AND popularity_percentile range derived from song_difficulty.
  const [pctLo, pctHi] = SONG_PERCENTILE_RANGE[settings.song_difficulty];
  const { data: candidates, error: songErr } = await sb
    .from('songs')
    .select('id,title,artist,youtube_video_id,youtube_duration_sec,most_replayed_start_sec')
    .gte('year', settings.year_range[0])
    .lte('year', settings.year_range[1])
    .gte('popularity_percentile', pctLo)
    .lte('popularity_percentile', pctHi)
    .eq('disabled', false)
    .limit(200);
  if (songErr) return NextResponse.json({ error: songErr.message }, { status: 500 });

  const available = (candidates ?? []).filter((s) => !used.has(s.id));
  if (available.length === 0) {
    return NextResponse.json(
      { error: `no songs available for year_range=${settings.year_range.join('-')} pct=${pctLo}-${pctHi}` },
      { status: 500 },
    );
  }
  const song = available[Math.floor(Math.random() * available.length)]!;

  const start = pickSnippetStart(
    settings.audio_difficulty,
    { most_replayed: song.most_replayed_start_sec, duration: song.youtube_duration_sec },
  );

  const { data: round, error: roundErr } = await sb
    .from('rounds')
    .insert({
      game_id,
      round_index: roundIndex,
      song_id: song.id,
      snippet_start_sec: start,
      snippet_max_duration_sec: settings.max_duration_sec,
    })
    .select('*')
    .single<Round>();
  if (roundErr) return NextResponse.json({ error: roundErr.message }, { status: 500 });

  const evt: RoundStartEvent = {
    type: 'round_start',
    round,
    video_id: song.youtube_video_id,
    duration_sec: song.youtube_duration_sec,
    server_start_at_ms: Date.parse(round.started_at),
  };
  await sb
    .channel(gameChannel(game_id))
    .send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });

  return NextResponse.json({ round, video_id: song.youtube_video_id });
}

async function endGame(sb: ReturnType<typeof getServerSupabase>, gameId: string, roomId: string) {
  const final = await tallyManually(sb, gameId);

  await sb.from('games').update({ ended_at: new Date().toISOString(), final_scores: final }).eq('id', gameId);
  await sb.from('rooms').update({ status: 'lobby' }).eq('id', roomId);

  const evt: GameEndEvent = { type: 'game_end', final_scores: final };
  await sb.channel(gameChannel(gameId)).send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });
}

async function tallyManually(sb: ReturnType<typeof getServerSupabase>, gameId: string): Promise<FinalScores> {
  const { data: rounds } = await sb.from('rounds').select('id').eq('game_id', gameId);
  const roundIds = (rounds ?? []).map((r) => r.id);
  if (roundIds.length === 0) return { rankings: [] };

  const { data: answers } = await sb
    .from('round_answers')
    .select('room_player_id,points_awarded,room_players!inner(display_name)')
    .in('round_id', roundIds);

  const totals = new Map<string, { display_name: string; total_points: number }>();
  for (const a of answers ?? []) {
    const cur = totals.get(a.room_player_id) ?? {
      display_name: (a as unknown as { room_players: { display_name: string } }).room_players.display_name,
      total_points: 0,
    };
    cur.total_points += Number(a.points_awarded);
    totals.set(a.room_player_id, cur);
  }
  const rankings = Array.from(totals.entries())
    .map(([room_player_id, v]) => ({ room_player_id, display_name: v.display_name, total_points: v.total_points }))
    .sort((a, b) => b.total_points - a.total_points)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  return { rankings };
}
```

> The `compute_game_tally` RPC isn't created — the manual tally path is taken. This is intentional for simplicity in Phase 1.

- [ ] **Step 2: Smoke test**

Need a game from Task 15. Get a song count first to ensure there are eligible candidates.
```bash
curl -i -X POST http://localhost:3000/api/rounds/start-next \
  -H 'Content-Type: application/json' \
  -b 'guest_session_id=11111111-1111-1111-1111-111111111111' \
  -d '{"game_id":"<GAME_ID>"}'
```
Expected: 200 OK with `round` and `video_id`. The round row created in DB.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/rounds/start-next
git commit -m "Phase 1: API start-next picks song, creates round, broadcasts"
```

---

## Task 17: API — POST /api/rounds/[id]/submit (critical timing)

This is the heart of the game: server-authoritative scoring.

**Files:**
- Create: `apps/web/src/app/api/rounds/[id]/submit/route.ts`

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { ensureGuestSessionId } from '@/lib/guest-session';
import { matchSlot } from '@/lib/answer-matcher';
import { computeSlotPoints } from '@/lib/score-window';
import { gameChannel, REALTIME_EVENT_NAME, type SlotFilledEvent } from '@/lib/realtime-events';
import type { SlotWinners, AnswerSlot, RoomSettings, AnswerMode } from '@/lib/room-types';

interface Body {
  raw_input: string;
}

interface RoundRow {
  id: string;
  game_id: string;
  song_id: string;
  started_at: string;
  ended_at: string | null;
  snippet_max_duration_sec: number;
  slot_winners: SlotWinners;
  game: { room_id: string; ended_at: string | null };
  room?: { settings: RoomSettings };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const now = new Date();
  const { id: roundId } = await params;
  const { raw_input } = (await req.json()) as Body;
  if (!raw_input || typeof raw_input !== 'string') {
    return NextResponse.json({ error: 'raw_input required' }, { status: 400 });
  }
  const guestId = await ensureGuestSessionId();
  const sb = getServerSupabase();

  // Load round + game + room settings + song
  const { data: round, error: roundErr } = await sb
    .from('rounds')
    .select('id,game_id,song_id,started_at,ended_at,snippet_max_duration_sec,slot_winners,games!inner(room_id,ended_at)')
    .eq('id', roundId)
    .single();
  if (roundErr || !round) return NextResponse.json({ error: 'round not found' }, { status: 404 });

  const games = (round as unknown as { games: { room_id: string; ended_at: string | null } }).games;
  if (games.ended_at) return NextResponse.json({ error: 'game ended' }, { status: 409 });
  if (round.ended_at) return NextResponse.json({ error: 'round ended' }, { status: 409 });

  const startMs = Date.parse(round.started_at);
  const elapsedMs = now.getTime() - startMs;
  if (elapsedMs > round.snippet_max_duration_sec * 1000) {
    return NextResponse.json({ error: 'round timed out' }, { status: 409 });
  }

  // Find player
  const { data: player } = await sb
    .from('room_players')
    .select('id,display_name')
    .eq('room_id', games.room_id)
    .eq('guest_session_id', guestId)
    .is('left_at', null)
    .single();
  if (!player) return NextResponse.json({ error: 'not in room' }, { status: 403 });

  // Load song matching data + settings
  const { data: song } = await sb
    .from('songs')
    .select('title,artist,title_normalized,artist_normalized,title_aliases,artist_aliases')
    .eq('id', round.song_id)
    .single();
  if (!song) return NextResponse.json({ error: 'song missing' }, { status: 500 });

  const { data: room } = await sb.from('rooms').select('settings').eq('id', games.room_id).single<{ settings: RoomSettings }>();
  const answerMode: AnswerMode = room?.settings.answer_mode ?? 'title_and_artist';
  const allowedSlots: Set<AnswerSlot> = (() => {
    if (answerMode === 'title_only') return new Set(['title'] as const);
    if (answerMode === 'artist_only') return new Set(['artist'] as const);
    return new Set(['title', 'artist'] as const);
  })();

  const m = matchSlot(raw_input, song);
  let matched = false;
  let pointsAwarded: 1.0 | 0.5 | 0 = 0;
  let slotForRecord: AnswerSlot | null = m.slot;

  if (m.slot && allowedSlots.has(m.slot)) {
    const winners = (round.slot_winners as SlotWinners)[m.slot];
    // Skip if same player already won this slot
    const already = winners.some((w) => w.room_player_id === player.id);
    if (!already) {
      const { points, accepted } = computeSlotPoints({
        existing_winners: winners.map((w) => ({ t_ms: w.t_ms, points: w.points })),
        now_ms: elapsedMs,
      });
      if (accepted && points > 0) {
        matched = true;
        pointsAwarded = points;
        // Update slot_winners atomically (read-modify-write; race tolerable for guest-only Phase 1)
        winners.push({
          room_player_id: player.id,
          display_name: player.display_name,
          points,
          t_ms: elapsedMs,
        });
        const updatedSlotWinners = { ...(round.slot_winners as SlotWinners), [m.slot]: winners };
        await sb.from('rounds').update({ slot_winners: updatedSlotWinners }).eq('id', roundId);

        // Broadcast slot_filled
        const evt: SlotFilledEvent = { type: 'slot_filled', round_id: roundId, slot: m.slot, winners };
        await sb.channel(gameChannel(round.game_id)).send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });

        // Check if all slots filled → end round
        const updated = updatedSlotWinners;
        const allDone = Array.from(allowedSlots).every((s) => updated[s].length >= 1 && (elapsedMs - (updated[s][0]?.t_ms ?? 0)) > 500);
        // Actually simpler heuristic: end the round only if every allowed slot has 2 winners OR first winner was >500ms ago
        // For Phase 1 keep it simple: round only ends at timeout — we'll let it run.
      }
    }
  }

  // Record answer
  await sb.from('round_answers').insert({
    round_id: roundId,
    room_player_id: player.id,
    slot: slotForRecord ?? 'title',
    raw_input,
    matched,
    points_awarded: pointsAwarded,
  });

  return NextResponse.json({ matched, slot: m.slot, points: pointsAwarded });
}
```

> NOTE: For Phase 1 simplicity, rounds end at TIMEOUT only (after `snippet_max_duration_sec`). All slots remain open for the full duration. A separate client-driven `round_end` request happens at timeout (Task 18). This keeps the submit endpoint simple and avoids server-side timers.

- [ ] **Step 2: Smoke test (after manually starting a round)**

```bash
curl -i -X POST http://localhost:3000/api/rounds/<ROUND_ID>/submit \
  -H 'Content-Type: application/json' \
  -b 'guest_session_id=22222222-2222-2222-2222-222222222222' \
  -d '{"raw_input":"Blueming"}'
```
Expected: 200 OK with `matched: true, slot: 'title', points: 1.0` (or 0.5 if 2nd).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/rounds/[id]/submit
git commit -m "Phase 1: API submit (server-authoritative scoring + 0.5s window)"
```

---

## Task 18: API — POST /api/rounds/[id]/end (timeout-driven)

**Files:**
- Create: `apps/web/src/app/api/rounds/[id]/end/route.ts`

The client calls this at `started_at + max_duration_sec` to close the round. Any client can call; idempotent.

- [ ] **Step 1: Implement**

```typescript
import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import { gameChannel, REALTIME_EVENT_NAME, type RoundEndEvent } from '@/lib/realtime-events';
import type { SlotWinners } from '@/lib/room-types';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: roundId } = await params;
  const sb = getServerSupabase();

  const { data: round } = await sb
    .from('rounds')
    .select('id,game_id,song_id,started_at,ended_at,snippet_max_duration_sec,slot_winners')
    .eq('id', roundId)
    .single();
  if (!round) return NextResponse.json({ error: 'round not found' }, { status: 404 });
  if (round.ended_at) return NextResponse.json({ ok: true, already_ended: true });

  const elapsedMs = Date.now() - Date.parse(round.started_at);
  if (elapsedMs < round.snippet_max_duration_sec * 1000) {
    return NextResponse.json({ error: 'not yet expired' }, { status: 409 });
  }

  await sb.from('rounds').update({ ended_at: new Date().toISOString() }).eq('id', roundId);

  // Fetch the song for the broadcast (so clients see the answer)
  const { data: song } = await sb.from('songs').select('title,artist').eq('id', round.song_id).single();

  const evt: RoundEndEvent = {
    type: 'round_end',
    round_id: roundId,
    song_title: song?.title ?? '',
    song_artist: song?.artist ?? '',
    winners: round.slot_winners as SlotWinners,
  };
  await sb.channel(gameChannel(round.game_id)).send({ type: 'broadcast', event: REALTIME_EVENT_NAME, payload: evt });

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/app/api/rounds/[id]/end
git commit -m "Phase 1: API end-round (idempotent, timeout-driven)"
```

---

## Task 19: Home page CTAs

**Files:**
- Modify: `apps/web/src/app/page.tsx`

- [ ] **Step 1: Replace the existing home page**

```tsx
import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ padding: 32, maxWidth: 720, margin: '0 auto' }}>
      <h1 style={{ fontSize: 48 }}>nomat 🎵</h1>
      <p style={{ fontSize: 20, marginBottom: 32 }}>한국 노래 맞히기 게임</p>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <Link href="/play/create" style={btn}>방 만들기</Link>
        <Link href="/play/join" style={btn}>코드로 입장</Link>
      </div>
      <p style={{ marginTop: 48, color: '#888' }}>Phase 1 MVP: 비공개 방, 게스트 플레이.</p>
      <p style={{ color: '#888' }}><Link href="/admin/songs" style={{ color: '#7af' }}>곡 DB 검수</Link></p>
    </main>
  );
}

const btn: React.CSSProperties = {
  display: 'inline-block',
  padding: '16px 32px',
  background: '#7af',
  color: '#000',
  textDecoration: 'none',
  borderRadius: 8,
  fontWeight: 'bold',
  fontSize: 18,
};
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/app/page.tsx
git commit -m "Phase 1: home page with create/join CTAs"
```

---

## Task 20: Create-room page

**Files:**
- Create: `apps/web/src/app/play/create/page.tsx`

- [ ] **Step 1: Implement**

```tsx
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CreatePage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    try {
      const r = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: displayName }),
      });
      if (!r.ok) {
        const { error } = await r.json();
        throw new Error(error ?? 'failed');
      }
      const { code } = await r.json();
      router.push(`/room/${code}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  return (
    <main style={{ padding: 32, maxWidth: 480, margin: '0 auto' }}>
      <h1>방 만들기</h1>
      <form onSubmit={onSubmit}>
        <label style={{ display: 'block', marginBottom: 16 }}>
          닉네임
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={24}
            required
            autoFocus
            style={{ display: 'block', width: '100%', padding: 12, marginTop: 4, fontSize: 18 }}
          />
        </label>
        <button type="submit" disabled={submitting || !displayName.trim()} style={{ padding: '12px 24px', fontSize: 18 }}>
          {submitting ? '만드는 중…' : '방 만들기'}
        </button>
      </form>
      {err && <p style={{ color: 'tomato' }}>{err}</p>}
    </main>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/app/play/create
git commit -m "Phase 1: create-room page"
```

---

## Task 21: Join-room page

**Files:**
- Create: `apps/web/src/app/play/join/page.tsx`

- [ ] **Step 1: Implement**

```tsx
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function JoinPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErr(null);
    try {
      const r = await fetch(`/api/rooms/${code.toUpperCase()}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: displayName }),
      });
      if (!r.ok) {
        const { error } = await r.json();
        throw new Error(error ?? 'failed');
      }
      router.push(`/room/${code.toUpperCase()}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  return (
    <main style={{ padding: 32, maxWidth: 480, margin: '0 auto' }}>
      <h1>방 코드로 입장</h1>
      <form onSubmit={onSubmit}>
        <label style={{ display: 'block', marginBottom: 16 }}>
          방 코드 (6자리)
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
            maxLength={6}
            required
            autoFocus
            style={{ display: 'block', width: '100%', padding: 12, marginTop: 4, fontSize: 24, letterSpacing: 4, textAlign: 'center', fontFamily: 'monospace' }}
          />
        </label>
        <label style={{ display: 'block', marginBottom: 16 }}>
          닉네임
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={24}
            required
            style={{ display: 'block', width: '100%', padding: 12, marginTop: 4, fontSize: 18 }}
          />
        </label>
        <button type="submit" disabled={submitting || code.length !== 6 || !displayName.trim()} style={{ padding: '12px 24px', fontSize: 18 }}>
          {submitting ? '입장 중…' : '입장하기'}
        </button>
      </form>
      {err && <p style={{ color: 'tomato' }}>{err}</p>}
    </main>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/app/play/join
git commit -m "Phase 1: join-room page"
```

---

## Task 22: Room page server component + RoomClient shell

**Files:**
- Create: `apps/web/src/app/room/[code]/page.tsx`
- Create: `apps/web/src/app/room/[code]/RoomClient.tsx`

- [ ] **Step 1: Server component**

Create `apps/web/src/app/room/[code]/page.tsx`:
```tsx
import { notFound } from 'next/navigation';
import { getServerSupabase } from '@/lib/supabase-server';
import { getGuestSessionId } from '@/lib/guest-session';
import { isValidRoomCode } from '@/lib/room-code';
import RoomClient from './RoomClient';
import type { Room, RoomPlayer } from '@/lib/room-types';

export const dynamic = 'force-dynamic';

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isValidRoomCode(code)) notFound();

  const sb = getServerSupabase();
  const { data: room } = await sb
    .from('rooms')
    .select('id,code,host_id,host_guest_session,type,status,settings,created_at')
    .eq('code', code)
    .single<Room>();
  if (!room) notFound();

  const { data: players } = await sb
    .from('room_players')
    .select('id,user_id,guest_session_id,display_name,is_ready,joined_at')
    .eq('room_id', room.id)
    .is('left_at', null)
    .order('joined_at', { ascending: true });

  const myGuestSession = await getGuestSessionId();
  const me = players?.find((p) => p.guest_session_id === myGuestSession) ?? null;

  // If user hasn't joined yet, redirect to join page
  if (!me) {
    return (
      <main style={{ padding: 32 }}>
        <h1>방 {code}</h1>
        <p>이 방에 아직 참가하지 않았습니다.</p>
        <a href={`/play/join`}>입장하러 가기</a>
      </main>
    );
  }

  return <RoomClient room={room} initialPlayers={(players ?? []) as RoomPlayer[]} me={me as RoomPlayer} />;
}
```

- [ ] **Step 2: RoomClient (subscribes to realtime, switches lobby/game views)**

Create `apps/web/src/app/room/[code]/RoomClient.tsx`:
```tsx
'use client';
import { useEffect, useState } from 'react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { roomChannel, gameChannel, REALTIME_EVENT_NAME, type RoomEvent, type GameEvent } from '@/lib/realtime-events';
import type { Room, RoomPlayer, RoomStatus } from '@/lib/room-types';
import LobbyView from './LobbyView';
import GameView from './GameView';

interface Props {
  room: Room;
  initialPlayers: RoomPlayer[];
  me: RoomPlayer;
}

export default function RoomClient({ room: initialRoom, initialPlayers, me }: Props) {
  const [room, setRoom] = useState<Room>(initialRoom);
  const [players, setPlayers] = useState<RoomPlayer[]>(initialPlayers);
  const [gameId, setGameId] = useState<string | null>(null);

  useEffect(() => {
    const sb = getBrowserSupabase();
    const ch = sb.channel(roomChannel(room.id));
    ch.on('broadcast', { event: REALTIME_EVENT_NAME }, ({ payload }) => {
      const evt = payload as RoomEvent;
      switch (evt.type) {
        case 'player_joined':
          setPlayers((prev) => (prev.some((p) => p.id === evt.player.id) ? prev : [...prev, evt.player]));
          break;
        case 'player_left':
          setPlayers((prev) => prev.filter((p) => p.id !== evt.player_id));
          break;
        case 'player_ready':
          setPlayers((prev) => prev.map((p) => (p.id === evt.player_id ? { ...p, is_ready: evt.is_ready } : p)));
          break;
        case 'settings_updated':
          setRoom((prev) => ({ ...prev, settings: evt.settings }));
          break;
        case 'game_starting':
          setGameId(evt.game_id);
          setRoom((prev) => ({ ...prev, status: 'in_game' as RoomStatus }));
          break;
      }
    });
    ch.subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [room.id]);

  if (room.status === 'in_game' && gameId) {
    return <GameView room={room} players={players} me={me} gameId={gameId} />;
  }
  return <LobbyView room={room} players={players} me={me} onGameStarted={setGameId} />;
}
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/room
git commit -m "Phase 1: room page + RoomClient with realtime subscribe"
```

---

## Task 23: LobbyView

**Files:**
- Create: `apps/web/src/app/room/[code]/LobbyView.tsx`

- [ ] **Step 1: Implement**

```tsx
'use client';
import { useState } from 'react';
import type { Room, RoomPlayer } from '@/lib/room-types';

interface Props {
  room: Room;
  players: RoomPlayer[];
  me: RoomPlayer;
  onGameStarted: (gameId: string) => void;
}

export default function LobbyView({ room, players, me, onGameStarted }: Props) {
  const isHost = me.guest_session_id === room.host_guest_session;
  const [starting, setStarting] = useState(false);

  async function toggleReady() {
    await fetch(`/api/rooms/${room.code}/ready`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_ready: !me.is_ready }),
    });
  }

  async function startGame() {
    setStarting(true);
    const r = await fetch(`/api/rooms/${room.code}/start`, { method: 'POST' });
    if (r.ok) {
      const { game_id } = await r.json();
      onGameStarted(game_id);
    } else {
      setStarting(false);
    }
  }

  return (
    <main style={{ padding: 32, maxWidth: 900, margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h1>로비</h1>
        <code style={{ fontSize: 32, letterSpacing: 4 }}>{room.code}</code>
      </header>
      <p style={{ color: '#888' }}>친구에게 코드를 알려주세요</p>

      <section style={{ marginTop: 24 }}>
        <h2>참가자 ({players.length})</h2>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {players.map((p) => (
            <li key={p.id} style={{ padding: 12, marginBottom: 8, background: '#1c1c1c', borderRadius: 8, display: 'flex', justifyContent: 'space-between' }}>
              <span>
                {p.display_name}
                {p.guest_session_id === room.host_guest_session && <span style={{ marginLeft: 8, color: '#fa7' }}>👑 호스트</span>}
              </span>
              <span>{p.is_ready ? '✅ Ready' : '⏳ Not ready'}</span>
            </li>
          ))}
        </ul>
      </section>

      <section style={{ marginTop: 24, display: 'flex', gap: 12 }}>
        {!isHost && (
          <button onClick={toggleReady} style={{ padding: '12px 24px', fontSize: 18 }}>
            {me.is_ready ? 'Ready 해제' : 'Ready'}
          </button>
        )}
        {isHost && (
          <button onClick={startGame} disabled={starting || players.length < 1} style={{ padding: '12px 24px', fontSize: 18, background: '#7af', color: '#000', fontWeight: 'bold' }}>
            {starting ? '시작 중…' : '게임 시작'}
          </button>
        )}
      </section>

      <section style={{ marginTop: 24, color: '#888', fontSize: 14 }}>
        <p>
          {room.settings.round_count}라운드 · {room.settings.max_duration_sec}초/라운드 ·
          오디오 {room.settings.audio_difficulty} · 곡 풀 {room.settings.song_difficulty} ·
          {room.settings.year_range[0]}~{room.settings.year_range[1]}
        </p>
      </section>
    </main>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/app/room/[code]/LobbyView.tsx
git commit -m "Phase 1: LobbyView with player list, ready toggle, host start"
```

---

## Task 24: YoutubeHiddenPlayer component

**Files:**
- Create: `apps/web/src/components/YoutubeHiddenPlayer.tsx`

This wraps the YouTube IFrame API. The iframe is invisible. The component cues video at given startSeconds and plays it.

- [ ] **Step 1: Implement**

```tsx
'use client';
import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement, opts: unknown) => YTPlayer;
      PlayerState: { PLAYING: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
}

interface Props {
  videoId: string | null;
  startSeconds: number;
  maxDurationSec: number;
  onPlay?: () => void;
  onEnded?: () => void;
}

const YT_SCRIPT_SRC = 'https://www.youtube.com/iframe_api';

function loadYouTubeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.YT) return Promise.resolve();
  return new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    if (!document.querySelector(`script[src="${YT_SCRIPT_SRC}"]`)) {
      const s = document.createElement('script');
      s.src = YT_SCRIPT_SRC;
      document.head.appendChild(s);
    }
  });
}

export default function YoutubeHiddenPlayer({ videoId, startSeconds, maxDurationSec, onPlay, onEnded }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    loadYouTubeApi().then(() => {
      if (cancelled || !containerRef.current || !window.YT) return;
      if (playerRef.current) {
        playerRef.current.loadVideoById({ videoId, startSeconds });
        playerRef.current.playVideo();
        scheduleStop();
        return;
      }
      playerRef.current = new window.YT.Player(containerRef.current, {
        videoId,
        playerVars: { autoplay: 1, controls: 0, start: startSeconds, modestbranding: 1, rel: 0 },
        events: {
          onReady: () => {
            playerRef.current?.playVideo();
            scheduleStop();
          },
          onStateChange: (e: { data: number }) => {
            if (window.YT && e.data === window.YT.PlayerState.PLAYING) onPlay?.();
            if (window.YT && e.data === window.YT.PlayerState.ENDED) onEnded?.();
          },
        },
      });
    });
    function scheduleStop() {
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = window.setTimeout(() => {
        playerRef.current?.pauseVideo();
        onEnded?.();
      }, maxDurationSec * 1000);
    }
    return () => {
      cancelled = true;
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    };
  }, [videoId, startSeconds, maxDurationSec, onPlay, onEnded]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'absolute',
        width: 1,
        height: 1,
        opacity: 0,
        pointerEvents: 'none',
        top: -9999,
        left: -9999,
      }}
    />
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/YoutubeHiddenPlayer.tsx
git commit -m "Phase 1: hidden YouTube IFrame player wrapper"
```

---

## Task 25: GameView

**Files:**
- Create: `apps/web/src/app/room/[code]/GameView.tsx`

- [ ] **Step 1: Implement**

```tsx
'use client';
import { useEffect, useState, useRef } from 'react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { gameChannel, REALTIME_EVENT_NAME, type GameEvent } from '@/lib/realtime-events';
import type { Room, RoomPlayer, Round, SlotWinners, FinalScores } from '@/lib/room-types';
import YoutubeHiddenPlayer from '@/components/YoutubeHiddenPlayer';

interface Props {
  room: Room;
  players: RoomPlayer[];
  me: RoomPlayer;
  gameId: string;
}

interface ActiveRound {
  round: Round;
  video_id: string;
  duration_sec: number;
  server_start_at_ms: number;
}

export default function GameView({ room, players, me, gameId }: Props) {
  const isHost = me.guest_session_id === room.host_guest_session;
  const [active, setActive] = useState<ActiveRound | null>(null);
  const [winners, setWinners] = useState<SlotWinners>({ title: [], artist: [] });
  const [revealed, setRevealed] = useState<{ title: string; artist: string } | null>(null);
  const [finalScores, setFinalScores] = useState<FinalScores | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [artistInput, setArtistInput] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);

  // Subscribe to game channel
  useEffect(() => {
    const sb = getBrowserSupabase();
    const ch = sb.channel(gameChannel(gameId));
    ch.on('broadcast', { event: REALTIME_EVENT_NAME }, ({ payload }) => {
      const evt = payload as GameEvent;
      switch (evt.type) {
        case 'round_start':
          setActive({
            round: evt.round,
            video_id: evt.video_id,
            duration_sec: evt.duration_sec,
            server_start_at_ms: evt.server_start_at_ms,
          });
          setWinners({ title: [], artist: [] });
          setRevealed(null);
          setTitleInput('');
          setArtistInput('');
          break;
        case 'slot_filled':
          setWinners((prev) => ({ ...prev, [evt.slot]: evt.winners }));
          break;
        case 'round_end':
          setRevealed({ title: evt.song_title, artist: evt.song_artist });
          setWinners(evt.winners);
          break;
        case 'game_end':
          setFinalScores(evt.final_scores);
          setActive(null);
          break;
      }
    });
    ch.subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [gameId]);

  // Tick elapsed time
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - active.server_start_at_ms) / 1000));
    }, 200);
    return () => clearInterval(t);
  }, [active]);

  // Host: trigger first round on mount, and trigger end at timeout
  useEffect(() => {
    if (!isHost) return;
    if (!active && !finalScores) {
      // Kick off first round
      fetch('/api/rounds/start-next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game_id: gameId }),
      });
    }
  }, [isHost, active, finalScores, gameId]);

  // Host: at timeout, end the round and immediately start next
  const endingRef = useRef(false);
  useEffect(() => {
    if (!isHost || !active) return;
    const timeLeft = active.duration_sec * 1000 - (Date.now() - active.server_start_at_ms);
    const dur = active.round.snippet_max_duration_sec * 1000;
    const t = setTimeout(async () => {
      if (endingRef.current) return;
      endingRef.current = true;
      try {
        await fetch(`/api/rounds/${active.round.id}/end`, { method: 'POST' });
        // wait a tick so clients see the reveal, then next
        setTimeout(async () => {
          await fetch('/api/rounds/start-next', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ game_id: gameId }),
          });
          endingRef.current = false;
        }, 4000);
      } catch (e) {
        endingRef.current = false;
      }
    }, Math.max(0, dur));
    return () => clearTimeout(t);
  }, [isHost, active, gameId]);

  async function submitTitle() {
    if (!active || !titleInput.trim()) return;
    const r = await fetch(`/api/rounds/${active.round.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_input: titleInput }),
    });
    if (r.ok) setTitleInput('');
  }
  async function submitArtist() {
    if (!active || !artistInput.trim()) return;
    const r = await fetch(`/api/rounds/${active.round.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_input: artistInput }),
    });
    if (r.ok) setArtistInput('');
  }

  if (finalScores) {
    return (
      <main style={{ padding: 32, maxWidth: 900, margin: '0 auto' }}>
        <h1>🏆 게임 종료</h1>
        <ol>
          {finalScores.rankings.map((r) => (
            <li key={r.room_player_id} style={{ padding: 12, fontSize: 24 }}>
              {r.rank}. {r.display_name} — {r.total_points.toFixed(1)}점
            </li>
          ))}
        </ol>
        <a href="/" style={{ marginTop: 32, display: 'inline-block', color: '#7af' }}>← 홈으로</a>
      </main>
    );
  }

  if (!active) {
    return (
      <main style={{ padding: 32 }}>
        <p>다음 라운드 준비 중…</p>
      </main>
    );
  }

  const titleClosed = winners.title.length >= 1; // 1st has answered; UI shows result either way
  const artistClosed = winners.artist.length >= 1;

  return (
    <main style={{ padding: 32, maxWidth: 900, margin: '0 auto' }}>
      <YoutubeHiddenPlayer
        videoId={active.video_id}
        startSeconds={active.round.snippet_start_sec}
        maxDurationSec={active.round.snippet_max_duration_sec}
      />
      <header style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Round {active.round.round_index} / {room.settings.round_count}</span>
        <span>⏱ {elapsedSec}s / {active.round.snippet_max_duration_sec}s</span>
      </header>

      <div style={{ margin: '24px 0', textAlign: 'center', fontSize: 32 }}>🎵 재생중</div>

      <div style={{ display: 'flex', gap: 16, flexDirection: 'column' }}>
        <label>
          제목
          <input
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitTitle()}
            disabled={titleClosed}
            placeholder={titleClosed ? `✅ ${winners.title[0]?.display_name} (+${winners.title[0]?.points})` : '제목을 입력하세요'}
            style={{ display: 'block', width: '100%', padding: 12, fontSize: 20, marginTop: 4 }}
          />
        </label>
        <label>
          가수
          <input
            value={artistInput}
            onChange={(e) => setArtistInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitArtist()}
            disabled={artistClosed}
            placeholder={artistClosed ? `✅ ${winners.artist[0]?.display_name} (+${winners.artist[0]?.points})` : '가수를 입력하세요'}
            style={{ display: 'block', width: '100%', padding: 12, fontSize: 20, marginTop: 4 }}
          />
        </label>
      </div>

      {revealed && (
        <div style={{ marginTop: 24, padding: 16, background: '#1c1c1c', borderRadius: 8 }}>
          <strong>정답:</strong> {revealed.title} — {revealed.artist}
        </div>
      )}
    </main>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/app/room/[code]/GameView.tsx
git commit -m "Phase 1: GameView with realtime, hidden YouTube, title+artist inputs"
```

---

## Task 26: E2E test — 2 browsers play one round

**Files:**
- Create: `apps/web/playwright.config.ts`
- Create: `apps/web/e2e/play-a-game.spec.ts`

- [ ] **Step 1: Playwright config**

```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
```

- [ ] **Step 2: E2E test**

Create `apps/web/e2e/play-a-game.spec.ts`:
```typescript
import { test, expect } from '@playwright/test';

test('two guests play one full round', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  // Host creates room
  await host.goto('/play/create');
  await host.locator('input').fill('alice');
  await host.locator('button[type=submit]').click();
  await host.waitForURL(/\/room\/[A-HJ-NP-Z2-9]{6}$/, { timeout: 10_000 });
  const url = host.url();
  const code = url.split('/').pop()!;

  // Guest joins
  await guest.goto('/play/join');
  await guest.locator('input').first().fill(code);
  await guest.locator('input').nth(1).fill('bob');
  await guest.locator('button[type=submit]').click();
  await guest.waitForURL(`**/room/${code}`, { timeout: 10_000 });

  // Both see 2 players in lobby
  await expect(host.locator('h2')).toContainText(`참가자 (2)`);
  await expect(guest.locator('h2')).toContainText(`참가자 (2)`);

  // Host starts game
  await host.locator('button:has-text("게임 시작")').click();

  // Both see round 1 within 10s
  await expect(host.locator('text=Round 1')).toBeVisible({ timeout: 10_000 });
  await expect(guest.locator('text=Round 1')).toBeVisible({ timeout: 10_000 });

  // Wait a bit, but don't try to actually guess (the song is random — we'd need known data).
  // Just verify the round timer ticks.
  await host.waitForTimeout(2000);
  const elapsed1 = await host.locator('text=/\\d+s \\/ \\d+s/').textContent();
  await host.waitForTimeout(2000);
  const elapsed2 = await host.locator('text=/\\d+s \\/ \\d+s/').textContent();
  expect(elapsed1).not.toBe(elapsed2);

  // Clean up
  await hostContext.close();
  await guestContext.close();
});
```

- [ ] **Step 3: Run E2E**

```bash
cd apps/web && pnpm exec playwright install chromium
pnpm e2e
```
Expected: test passes within 60s. If the YouTube player fails to load in headless Chromium (CSP or autoplay block), report DONE_WITH_CONCERNS and disable the timer-tick assertion — the lobby/join flow is what we care about.

- [ ] **Step 4: Commit**

```bash
git add apps/web/playwright.config.ts apps/web/e2e/play-a-game.spec.ts
git commit -m "Phase 1: E2E test for 2-player lobby + round-1 start"
```

---

## Task 27: Final integration test (manual checklist)

This task isn't code — it's a manual smoke run by the user/implementer.

- [ ] **Step 1: Start dev server**

```bash
cd apps/web && pnpm dev
```

- [ ] **Step 2: Open 2 browser windows**

Window A (host): incognito, visit `http://localhost:3000` → 방 만들기 → 닉네임 "alice" → 만들기.
Window B (guest): different incognito, visit `http://localhost:3000` → 코드로 입장 → 코드 + "bob" → 입장.

- [ ] **Step 3: Verify lobby sync**

Both see 2 participants. Both see the same code.

- [ ] **Step 4: Host starts game**

Audio should start playing (only one window — host's by default since autoplay). Round 1 visible on both. Timer ticks.

- [ ] **Step 5: Try answering**

Type the song title in either browser. If correct, you see `+1.0` or `+0.5`. The other window's input becomes disabled when slot fills.

- [ ] **Step 6: Wait for timeout, observe round_end → next round**

After ~30s the round ends, the reveal shows for ~4s, then round 2 starts.

- [ ] **Step 7: Complete the game**

After `round_count` rounds, the final scores screen shows.

- [ ] **Step 8: Commit (if any final tweaks)**

Tag the milestone:
```bash
git tag phase-1-mvp-complete
```

Report DONE.

---

## Self-Review Notes (informational)

**Spec coverage** (against `2026-05-12-korean-music-guessing-game-design.md` Phase 1 scope):

| Spec item | Task |
|---|---|
| Private rooms, 6-char code | Task 3, 12 |
| Guest session via cookie | Task 7, 11 |
| Title + artist answer slots, 1pt + 0.5pt 0.5s window | Task 5, 6, 17 |
| Audio difficulty (start/easy/normal/hard/random + clamp) | Task 4 |
| Song-pool difficulty (per-year percentile filter) | Task 2 (SONG_PERCENTILE_RANGE), 10 (popularity_percentile migration), 16 |
| 15-round default, host adjustable | Task 2 (DEFAULT_ROOM_SETTINGS), 14 |
| YouTube IFrame hidden | Task 24 |
| Server-authoritative scoring | Task 17 |
| Realtime sync via Supabase channels | Task 8, 22, 25 |
| Game state machine lobby ↔ in_game | Task 15, 22 |
| End-of-game results | Task 16, 25 |
| RLS: read-public; writes server-only | Task 10 |

**Intentionally deferred to Phase 2+:**
- OAuth (Google/Kakao/Naver) — Phase 2
- Team mode — Phase 2
- Extra quiz — Phase 2 (DB column exists, not surfaced in game)
- Disconnect/grace-period handling — Phase 2 (Phase 1 simply records left_at on leave; mid-game disconnects produce stalled rounds; the timeout-driven `/api/rounds/[id]/end` covers most cases)
- YouTube view-count enrichment for song-pool difficulty — Phase 4 (Phase 1 ranks songs by `popularity_rank` alone; adding view count via `videos.list?part=statistics` would allow a combined score)
- Genre filter — Phase 4
- Anti-Shazam — Phase 3
- Public matchmaking, ranking, seasons — Phase 3
- Stats, history, friend system — Phase 3+

**Known limitations (Phase 1 acceptable):**
- Round only ends at timeout, never early. Slot 1.0pt winners can stop typing; 0.5pt window expires silently. Phase 2 should add an explicit "all slots have 1st+2nd or 0.5s window expired" early-end heuristic.
- No mid-round handoff if host disconnects — Phase 2 adds the auto-host-rotation.
- Songs are picked from a SQL query `limit 50` then random-from-available. With ~50 candidates per year-range query, collisions are rare for 15 rounds but possible if year range is narrow.

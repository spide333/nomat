import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// We import KeyPool dynamically inside tests so each test gets a fresh module
// (vitest reuses modules by default; we work around by passing stateFilePath as
// a constructor arg, which isolates file state, and resetting env before each test).

import { KeyPool } from './key-pool.js';

// ─── helpers ────────────────────────────────────────────────────────────────

function makeTmpDir() {
  return mkdtempSync(join(tmpdir(), 'yt-key-pool-test-'));
}

function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

function utcYesterday() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ─── env management ─────────────────────────────────────────────────────────

const ENV_KEYS = [
  'YOUTUBE_DATA_API_KEY',
  ...Array.from({ length: 9 }, (_, i) => `YOUTUBE_DATA_API_KEY_${i + 2}`),
];

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = savedEnv[k];
    }
  }
});

// ─── tests ──────────────────────────────────────────────────────────────────

describe('KeyPool', () => {
  it('1. empty env → throws "no YouTube API keys configured" on getCurrentKey()', () => {
    const dir = makeTmpDir();
    const pool = new KeyPool(join(dir, 'state.json'));
    expect(() => pool.getCurrentKey()).toThrow('no YouTube API keys configured');
    rmSync(dir, { recursive: true });
  });

  it('2. one key configured → pool size 1, getCurrentKey returns it, markCurrentKeyExhausted makes allExhausted() true', () => {
    process.env.YOUTUBE_DATA_API_KEY = 'key-alpha';
    const dir = makeTmpDir();
    const pool = new KeyPool(join(dir, 'state.json'));

    expect(pool.keyCount()).toBe(1);
    expect(pool.getCurrentKey()).toBe('key-alpha');
    expect(pool.allExhausted()).toBe(false);

    pool.markCurrentKeyExhausted();

    expect(pool.allExhausted()).toBe(true);
    rmSync(dir, { recursive: true });
  });

  it('3. three keys → rotates first→second→third on exhaust, then allExhausted() is true', () => {
    process.env.YOUTUBE_DATA_API_KEY = 'key-1';
    process.env.YOUTUBE_DATA_API_KEY_2 = 'key-2';
    process.env.YOUTUBE_DATA_API_KEY_3 = 'key-3';
    const dir = makeTmpDir();
    const pool = new KeyPool(join(dir, 'state.json'));

    expect(pool.keyCount()).toBe(3);
    expect(pool.getCurrentKey()).toBe('key-1');

    pool.markCurrentKeyExhausted();
    expect(pool.getCurrentKey()).toBe('key-2');

    pool.markCurrentKeyExhausted();
    expect(pool.getCurrentKey()).toBe('key-3');

    pool.markCurrentKeyExhausted();
    expect(pool.allExhausted()).toBe(true);
    rmSync(dir, { recursive: true });
  });

  it('4. persistence: state file with today date + exhausted index restores exhausted on init', () => {
    process.env.YOUTUBE_DATA_API_KEY = 'key-A';
    process.env.YOUTUBE_DATA_API_KEY_2 = 'key-B';
    const dir = makeTmpDir();
    const stateFile = join(dir, 'state.json');

    // Write a state file that marks index 0 as exhausted for today
    writeFileSync(
      stateFile,
      JSON.stringify({ date_utc: utcToday(), exhausted_indices: [0] }),
      'utf8',
    );

    const pool = new KeyPool(stateFile);

    // Index 0 (key-A) is exhausted, so pool should start on key-B
    expect(pool.getCurrentKey()).toBe('key-B');
    rmSync(dir, { recursive: true });
  });

  it('5. persistence: state file with YESTERDAY date → all keys fresh again', () => {
    process.env.YOUTUBE_DATA_API_KEY = 'key-X';
    process.env.YOUTUBE_DATA_API_KEY_2 = 'key-Y';
    const dir = makeTmpDir();
    const stateFile = join(dir, 'state.json');

    // Write a state file from yesterday marking both exhausted
    writeFileSync(
      stateFile,
      JSON.stringify({ date_utc: utcYesterday(), exhausted_indices: [0, 1] }),
      'utf8',
    );

    const pool = new KeyPool(stateFile);

    // All keys fresh → starts at index 0
    expect(pool.getCurrentKey()).toBe('key-X');
    expect(pool.allExhausted()).toBe(false);
    rmSync(dir, { recursive: true });
  });
});

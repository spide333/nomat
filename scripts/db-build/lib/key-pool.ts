import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// ─── types ───────────────────────────────────────────────────────────────────

interface KeyStateFile {
  date_utc: string;
  exhausted_indices: number[];
}

// ─── default state file path ─────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATE_FILE = join(__dirname, '..', 'data', 'raw', 'yt-key-state.json');

// ─── helpers ─────────────────────────────────────────────────────────────────

function utcDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function collectKeys(): string[] {
  const keys: string[] = [];
  const primary = process.env.YOUTUBE_DATA_API_KEY;
  if (primary) keys.push(primary);
  for (let n = 2; n <= 10; n++) {
    const k = process.env[`YOUTUBE_DATA_API_KEY_${n}`];
    if (k) keys.push(k);
  }
  return keys;
}

function loadState(stateFilePath: string): Set<number> {
  if (!existsSync(stateFilePath)) return new Set();
  try {
    const raw = JSON.parse(readFileSync(stateFilePath, 'utf8')) as KeyStateFile;
    if (raw.date_utc !== utcDateString()) return new Set(); // stale — treat all as fresh
    return new Set(raw.exhausted_indices);
  } catch {
    return new Set();
  }
}

function persistState(stateFilePath: string, exhaustedIndices: Set<number>): void {
  const dir = stateFilePath.replace(/[\\/][^\\/]+$/, '');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const data: KeyStateFile = {
    date_utc: utcDateString(),
    exhausted_indices: Array.from(exhaustedIndices).sort((a, b) => a - b),
  };
  writeFileSync(stateFilePath, JSON.stringify(data, null, 2), 'utf8');
}

// ─── KeyPool ─────────────────────────────────────────────────────────────────

export class KeyPool {
  private readonly keys: string[];
  private readonly exhausted: Set<number>;
  private readonly stateFilePath: string;

  constructor(stateFilePath: string = DEFAULT_STATE_FILE) {
    this.stateFilePath = stateFilePath;
    this.keys = collectKeys();
    this.exhausted = loadState(stateFilePath);
  }

  /** Total number of configured keys (exhausted or not). */
  keyCount(): number {
    return this.keys.length;
  }

  /** True when every configured key has been marked exhausted. */
  allExhausted(): boolean {
    if (this.keys.length === 0) return true;
    return this.exhausted.size >= this.keys.length;
  }

  /**
   * Return the first non-exhausted key.
   * Throws if no keys are configured or all are exhausted.
   */
  getCurrentKey(): string {
    if (this.keys.length === 0) {
      throw new Error('no YouTube API keys configured');
    }
    for (let i = 0; i < this.keys.length; i++) {
      if (!this.exhausted.has(i)) return this.keys[i];
    }
    throw new Error('all YouTube API keys are exhausted for today');
  }

  /**
   * Mark the current (lowest-index non-exhausted) key as exhausted,
   * persist state to disk.
   */
  markCurrentKeyExhausted(): void {
    if (this.keys.length === 0) return;
    // Find current key index
    for (let i = 0; i < this.keys.length; i++) {
      if (!this.exhausted.has(i)) {
        this.exhausted.add(i);
        persistState(this.stateFilePath, this.exhausted);
        return;
      }
    }
    // All already exhausted — persist anyway (idempotent)
    persistState(this.stateFilePath, this.exhausted);
  }
}

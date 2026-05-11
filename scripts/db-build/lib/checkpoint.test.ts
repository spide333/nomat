import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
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

  it('writes the final file and leaves no .tmp sibling', () => {
    saveCheckpoint(dir, 'stage-1', { initial: true });
    expect(existsSync(join(dir, 'stage-1.json'))).toBe(true);
    expect(existsSync(join(dir, 'stage-1.json.tmp'))).toBe(false);
  });

  it('returns null for a corrupt (invalid JSON) checkpoint file', () => {
    writeFileSync(join(dir, 'stage-x.json'), '{not valid', 'utf8');
    expect(loadCheckpoint(dir, 'stage-x')).toBeNull();
  });
});

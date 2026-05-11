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

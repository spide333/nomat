import type { MostReplayed } from '@nomat/shared';

/** Normalized heatmap marker. The on-the-wire YouTube field names are longer; we map them on read. */
export interface HeatMarker {
  startMillis: number;
  durationMillis: number;
  intensityScoreNormalized: number; // 0..1
}

/**
 * Walk the ytInitialData tree looking for a node containing `heatMarkers: [...]`.
 * Returns the normalized HeatMarker[] or null.
 *
 * Tolerates field-name drift: keys may be wrapped as
 *   { heatMarkerRenderer: { timeRangeStartMillis, markerDurationMillis, heatMarkerIntensityScoreNormalized } }
 * (this is the current MWEB shape), or as raw markers with shorter aliases.
 */
export function findHeatMarkers(root: unknown): HeatMarker[] | null {
  if (!root || typeof root !== 'object') return null;
  const queue: unknown[] = [root];
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    const obj = node as Record<string, unknown>;
    if ('heatMarkers' in obj && Array.isArray(obj.heatMarkers)) {
      const normalized = normalizeMarkers(obj.heatMarkers);
      if (normalized.length > 0) return normalized;
    }
    for (const v of Object.values(obj)) {
      if (v && typeof v === 'object') queue.push(v);
    }
  }
  return null;
}

interface RawMarker {
  // Real MWEB names
  timeRangeStartMillis?: number;
  markerDurationMillis?: number;
  heatMarkerIntensityScoreNormalized?: number;
  // Possible short aliases (for forward/backward compat)
  startMillis?: number;
  durationMillis?: number;
  intensityScoreNormalized?: number;
}

function normalizeMarkers(raw: unknown[]): HeatMarker[] {
  const out: HeatMarker[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const cand = ((m as { heatMarkerRenderer?: RawMarker }).heatMarkerRenderer ?? m) as RawMarker;
    const startMillis = cand.timeRangeStartMillis ?? cand.startMillis;
    const durationMillis = cand.markerDurationMillis ?? cand.durationMillis;
    const intensity = cand.heatMarkerIntensityScoreNormalized ?? cand.intensityScoreNormalized;
    if (
      typeof startMillis === 'number' &&
      typeof durationMillis === 'number' &&
      typeof intensity === 'number'
    ) {
      out.push({
        startMillis,
        durationMillis,
        intensityScoreNormalized: intensity,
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

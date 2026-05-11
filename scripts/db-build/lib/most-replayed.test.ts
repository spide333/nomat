import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findHeatMarkers, pickHottestSegment, parseYtInitialData } from './most-replayed.js';

const withHeat = JSON.parse(
  readFileSync(join(import.meta.dirname, '../data/fixtures/ytinitialdata-blueming.json'), 'utf8'),
);
const noHeat = JSON.parse(
  readFileSync(join(import.meta.dirname, '../data/fixtures/ytinitialdata-no-heatmap.json'), 'utf8'),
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

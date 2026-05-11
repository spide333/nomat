import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scoreCandidate, pickBestVideo, parseDurationToSec } from './youtube.js';

const searchFixture = JSON.parse(
  readFileSync(join(import.meta.dirname, '../data/fixtures/youtube-search-iu-blueming.json'), 'utf8'),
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
      { videoTitle: '아이유(IU) - Blueming(블루밍) [Official MV]', channelTitle: '1theK (원더케이)' },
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

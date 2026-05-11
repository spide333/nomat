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

import * as cheerio from 'cheerio';
import { request } from 'undici';
import type { SeedSong } from '@nomat/shared';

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

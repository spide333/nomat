import * as cheerio from 'cheerio';
import type { SeedSong } from '@nomat/shared';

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

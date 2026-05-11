/**
 * Canonical normalization for song-title / artist-name matching.
 *
 * Order:
 * 1. Lowercase (ASCII only — Hangul untouched).
 * 2. Remove parenthesized substrings: (...), [...], {...} including content.
 * 3. Remove all whitespace.
 * 4. Remove punctuation: . , ! ? ' " - _ : ; / \ + & * # @ ~ ` ^ < > = | $ %
 *    and typographic characters: – (en dash), — (em dash), … (ellipsis), · (middle dot)
 *
 * Hangul jamo are NOT decomposed. "라일락" stays "라일락".
 * Result is byte-comparable and codepoint-stable.
 */
export function normalizeForMatch(input: string): string {
  // 1. Lowercase
  let s = input.toLowerCase();
  // 2. Strip parenthesized substrings (non-nested; one pass is fine for our data)
  s = s.replace(/[(\[{][^)\]}]*[)\]}]/g, '');
  // 3. Strip whitespace
  s = s.replace(/\s+/g, '');
  // 4. Strip punctuation
  s = s.replace(/[.,!?'"\-_:;/\\+&*#@~`^<>=|$%–—…·]/g, '');
  return s;
}

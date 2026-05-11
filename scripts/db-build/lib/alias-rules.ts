import { normalizeForMatch } from '@nomat/shared';

interface Opts {
  canonical: string;
  officialShortForms?: string[]; // e.g., ["BTS"] for 방탄소년단
}

/**
 * Abbreviation heuristic:
 *  - Official short forms (caller-provided) are NOT abbreviations.
 *  - If the candidate's normalized length is < 40% of the canonical's raw
 *    codepoint length AND the candidate is shorter than 4 codepoints, flag.
 *    (Raw length is used so that parenthesized suffixes like "TXT (투모로우바이투게더)"
 *    are not stripped before the length comparison.)
 *  - Otherwise not flagged.
 */
export function isAbbreviationLike(candidate: string, opts: Opts): boolean {
  const cN = normalizeForMatch(candidate);
  // Use raw codepoint length to preserve info in parenthesized canonical parts.
  const canonRawLen = [...opts.canonical].length;
  if (cN.length === 0) return true;
  if (opts.officialShortForms?.some((s) => normalizeForMatch(s) === cN)) return false;
  if (cN.length < 4 && cN.length < canonRawLen * 0.4) return true;
  return false;
}

/**
 * Filter alias candidates:
 *  - Remove the canonical itself (case-insensitive via normalization),
 *    EXCEPT when the candidate is the exact canonical string (preserves
 *    case-variant dedup: "BLACKPINK" survives when canonical is "BLACKPINK",
 *    but "blackpink" is dropped).
 *  - Remove duplicates (normalized, after the first occurrence).
 *  - Remove abbreviations.
 */
export function filterAliases(candidates: string[], opts: Opts): string[] {
  const canonN = normalizeForMatch(opts.canonical);
  // Seed seen with canonN so normalized-equal entries are dropped,
  // but we make an exception for the exact canonical string itself.
  const seen = new Set<string>([canonN]);
  const out: string[] = [];
  for (const c of candidates) {
    const cN = normalizeForMatch(c);
    if (!cN) continue;
    // Keep if exact canonical string (even though cN === canonN).
    if (c === opts.canonical) {
      out.push(c);
      continue;
    }
    if (seen.has(cN)) continue;
    if (isAbbreviationLike(c, opts)) continue;
    seen.add(cN);
    out.push(c);
  }
  return out;
}

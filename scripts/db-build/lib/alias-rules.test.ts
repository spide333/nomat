import { describe, it, expect } from 'vitest';
import { isAbbreviationLike, filterAliases } from './alias-rules.js';

describe('isAbbreviationLike', () => {
  it('flags 2-3 char Korean abbreviations of longer Korean names', () => {
    expect(isAbbreviationLike('블핑', { canonical: 'BLACKPINK' })).toBe(true);
    expect(isAbbreviationLike('투바투', { canonical: 'TXT (투모로우바이투게더)' })).toBe(true);
  });

  it('does not flag full Korean transliterations', () => {
    expect(isAbbreviationLike('블랙핑크', { canonical: 'BLACKPINK' })).toBe(false);
    expect(isAbbreviationLike('다이너마이트', { canonical: 'Dynamite' })).toBe(false);
  });

  it('accepts official English short forms (BTS for 방탄소년단)', () => {
    expect(isAbbreviationLike('BTS', { canonical: '방탄소년단', officialShortForms: ['BTS'] })).toBe(false);
  });

  it('flags candidate shorter than 40% of canonical length', () => {
    expect(isAbbreviationLike('다마', { canonical: 'Dynamite' })).toBe(true);
  });

  it('does not flag aliases of similar length', () => {
    expect(isAbbreviationLike('Lilac', { canonical: '라일락' })).toBe(false);
  });
});

describe('filterAliases', () => {
  it('removes abbreviations and dedupes (case-insensitive)', () => {
    const out = filterAliases(['BLACKPINK', 'blackpink', '블랙핑크', '블핑'], { canonical: 'BLACKPINK' });
    expect(out).toEqual(['BLACKPINK', '블랙핑크']);
  });

  it('drops aliases equal to canonical (case-insensitive)', () => {
    const out = filterAliases(['lilac', 'LILAC', '라일락'], { canonical: 'Lilac' });
    expect(out).toEqual(['라일락']);
  });
});

// Excludes I, O, 0, 1 to avoid visual confusion
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

const VALID_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export function isValidRoomCode(s: string): boolean {
  return VALID_RE.test(s);
}

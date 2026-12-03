// Rules for suggesting that two catalog entries may be the same work. The
// result only ever produces *suggestions*; linking is always a user choice.

const MIN_CONTAINED_LENGTH = 3;

// Titles are compared without case, spacing or punctuation.
export function normalizeTitle(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

// Equal titles match; otherwise one must contain the other and the shorter one
// must be long enough that a short fragment ("a", "ab") cannot match by chance.
export function isTitleMatch(a: string, b: string): boolean {
  const x = normalizeTitle(a);
  const y = normalizeTitle(b);
  if (x.length === 0 || y.length === 0) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= MIN_CONTAINED_LENGTH && long.includes(short);
}

export function authorTokens(value: string): string[] {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 0);
}

// Order-insensitive, so "Hermann Hesse" and "Hesse, Hermann" share a key.
// Names in different scripts ("헤르만 헤세") intentionally do not match.
export function authorKey(value: string): string {
  return authorTokens(value).sort().join(" ");
}

// An empty author never matches anything, including another empty author.
export function isAuthorMatch(a: string, b: string): boolean {
  const x = authorKey(a);
  return x.length > 0 && x === authorKey(b);
}

// ISBN helpers. Everything is normalized to ISBN-13, the stored form.

const stripSeparators = (input: string) => input.replace(/[\s-]/g, "").toUpperCase();

function isbn13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function isValidIsbn13(value: string): boolean {
  return /^\d{13}$/.test(value) && isbn13CheckDigit(value.slice(0, 12)) === Number(value[12]);
}

function isValidIsbn10(value: string): boolean {
  if (!/^\d{9}[\dX]$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const digit = value[i] === "X" ? 10 : Number(value[i]);
    sum += digit * (10 - i);
  }
  return sum % 11 === 0;
}

// Returns a valid ISBN-13 for an ISBN-13 or ISBN-10 input (hyphens and
// spaces allowed), or null when the input is not a valid ISBN.
export function toIsbn13(input: string): string | null {
  const value = stripSeparators(input);
  if (value.length === 13) return isValidIsbn13(value) ? value : null;
  if (value.length === 10 && isValidIsbn10(value)) {
    const first12 = `978${value.slice(0, 9)}`;
    return `${first12}${isbn13CheckDigit(first12)}`;
  }
  return null;
}

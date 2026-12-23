const MIN_WORD_LENGTH = 2;
const MAX_WORD_LENGTH = 100;

export function isValidWord(word: string): boolean {
  if (word.length < MIN_WORD_LENGTH || word.length > MAX_WORD_LENGTH) {
    return false;
  }

  return true;
}

export function normalizeWord(word: string): string {
  return word.toLowerCase();
}

export function isWordToken(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) return false;

  const match = trimmed.match(/^\w+$/);
  return match !== null && isValidWord(trimmed);
}

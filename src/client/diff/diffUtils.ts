import { type DiffFile } from '../../types/diff';

export async function generateDiffHash(diffContent: string): Promise<string> {
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(diffContent);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    console.warn('Crypto API not available, using fallback hash');
    return simpleHash(diffContent);
  }
}

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16);
}

export function getDiffContentForHashing(file: DiffFile): string {
  const chunks = file.chunks
    .map((chunk) => {
      const lines = chunk.lines.map((line) => `${line.type}:${line.content}`).join('\n');
      return `${chunk.header}\n${lines}`;
    })
    .join('\n\n');

  return `${file.path}\n${file.status}\n${chunks}`;
}

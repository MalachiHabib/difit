import type { FileChange } from '../hooks/useRounds';

const MAX_MARKED_LINES = 3000;

/** Tints the diff lines that changed after the latest send, so the eye goes to what's new. */
export function ChangedLines({ files }: { files: FileChange[] }) {
  const selectors: string[] = [];
  for (const file of files) {
    const scope = `[data-file-path="${CSS.escape(file.path)}"]`;
    for (const range of file.ranges) {
      for (let line = range.start; line <= range.end; line += 1) {
        if (selectors.length >= MAX_MARKED_LINES) break;
        selectors.push(`${scope} tr[data-new-line="${line}"] > td`);
      }
    }
  }
  if (selectors.length === 0) return null;
  const all = selectors.join(',\n');
  const gutters = selectors.map((selector) => `${selector}:first-child`).join(',\n');
  return (
    <style>{`${all} { background-image: linear-gradient(rgb(163 113 247 / 0.16), rgb(163 113 247 / 0.16)); }
${gutters} { box-shadow: inset 3px 0 #a371f7; }`}</style>
  );
}

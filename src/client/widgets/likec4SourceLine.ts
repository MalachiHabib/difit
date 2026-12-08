export type DiagramSubject =
  | { kind: 'element'; fqn: string }
  | { kind: 'relationship'; source: string; target: string; label?: string | null };

const RELATIONSHIP = /^\s*([\w.]+)\s*(?:-\[[^\]]*\])?->\s*([\w.]+)/;

/** Finds the 1-based line in LikeC4 source that declares an element or relationship. If none matches, returns null. */
export function findSourceLine(source: string, subject: DiagramSubject): number | null {
  const lines = source.split('\n').map((text, index) => ({ line: index + 1, text: text.trim() }));

  if (subject.kind === 'element') {
    const declaration = new RegExp(`^${escape(lastSegment(subject.fqn))}\\s*=`);
    return lines.find(({ text }) => declaration.test(text))?.line ?? null;
  }

  const from = lastSegment(subject.source);
  const to = lastSegment(subject.target);
  const matches = lines.filter(({ text }) => {
    const [, left, right] = RELATIONSHIP.exec(text) ?? [];
    return (
      left !== undefined &&
      right !== undefined &&
      lastSegment(left) === from &&
      lastSegment(right) === to
    );
  });
  const { label } = subject;
  const match =
    (label ? matches.find(({ text }) => text.includes(label)) : undefined) ?? matches[0];
  return match?.line ?? null;
}

/** Describes a subject in LikeC4 notation, such as `A -> B 'calls'`. */
export function describeSubject(subject: DiagramSubject): string {
  if (subject.kind === 'element') return lastSegment(subject.fqn);
  const label = subject.label ? ` '${subject.label}'` : '';
  return `${lastSegment(subject.source)} -> ${lastSegment(subject.target)}${label}`;
}

function lastSegment(fqn: string): string {
  return fqn.slice(fqn.lastIndexOf('.') + 1);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

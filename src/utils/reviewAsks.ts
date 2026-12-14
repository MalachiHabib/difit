/** A question the reviewer can start a comment with, and the tag its thread gets. */
export type ReviewAsk = {
  tag: string;
  label: string;
  prefix: string;
};

export const REVIEW_ASKS: ReviewAsk[] = [
  { tag: 'what-if', label: 'What if', prefix: 'What if ' },
  { tag: 'diagram', label: 'Diagram', prefix: 'Diagram: ' },
  { tag: 'articles', label: 'Articles', prefix: 'Articles: ' },
];

const startsWithAsk = (body: string, ask: ReviewAsk) =>
  body.trimStart().toLowerCase().startsWith(ask.prefix.trim().toLowerCase());

/** Gets the tag of the ask a comment starts with. If it starts with none, returns undefined. */
export function getReviewAskTag(body: string): string | undefined {
  return REVIEW_ASKS.find((ask) => startsWithAsk(body, ask))?.tag;
}

/** Starts a comment with an ask, replacing the ask it already starts with. */
export function applyReviewAsk(body: string, ask: ReviewAsk): string {
  const current = REVIEW_ASKS.find((other) => startsWithAsk(body, other));
  const rest = current ? body.trimStart().slice(current.prefix.trim().length).trimStart() : body;
  return ask.prefix + rest;
}

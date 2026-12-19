import type { Look, LookMessage, LookSpot } from '../types/look.js';

/** Formats a spot as difit writes places everywhere, like "src/app.ts:L4-L9". */
const formatSpot = ({ file, start, end }: LookSpot): string =>
  start === end ? `${file}:L${start}` : `${file}:L${start}-L${end}`;

/** Whether a look is still being talked about. If its comment was removed, it opens again. */
export const isOpenLook = (look: Look, threadIds: ReadonlySet<string>): boolean =>
  look.threadId === undefined || !threadIds.has(look.threadId);

/** Whether the reviewer asked last, so the agent owes an answer. */
export const isWaiting = (look: Look): boolean => look.messages.at(-1)?.from === 'reviewer';

const formatMessage = (message: LookMessage) => {
  const who = message.from === 'reviewer' ? 'Reviewer' : 'You';
  const where = message.viewing ? ` (looking at ${message.viewing})` : '';
  return `${who}${where}: ${message.body}`;
};

/** Formats a look's questions for the agent, with the conversation so far when `isFirst`. */
export function formatQuestion(look: Look, isFirst: boolean): string {
  const lastAnswer = look.messages.map((message) => message.from).lastIndexOf('agent');
  const messages = isFirst ? look.messages : look.messages.slice(lastAnswer + 1);
  const name = look.name ? ` (${look.name})` : '';
  return [
    `Design question ${look.id} on ${formatSpot(look)}${name}`,
    ...messages.map(formatMessage),
  ].join('\n');
}

/** Tells the agent which code is still being designed, so a round leaves it alone. */
export function formatHeldSpots(looks: Look[]): string {
  if (looks.length === 0) return '';
  return [
    "Still being designed with the reviewer. Don't change this code yet; do everything else:",
    ...looks.map((look) => `- ${formatSpot(look)}`),
  ].join('\n');
}

/** Writes the comment an answer turns into: what was asked, the answer, and any last words. */
export function buildComment(look: Look, answerId: string, note = ''): string {
  const index = look.messages.findIndex((message) => message.id === answerId);
  const question = look.messages
    .slice(0, index)
    .filter((message) => message.from === 'reviewer')
    .at(-1)?.body;
  return [`Build this: ${question ?? ''}`.trim(), look.messages[index]?.body, note.trim()]
    .filter(Boolean)
    .join('\n\n');
}

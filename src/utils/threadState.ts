/**
 * Where a thread stands for the reviewer.
 * - `needs-you`: the agent asked something and is waiting on an answer.
 * - `with-agent`: the reviewer spoke last.
 * - `note`: the agent left a note that asks nothing.
 * - `done`: the agent replied to the reviewer without asking anything back.
 */
export type ThreadState = 'needs-you' | 'with-agent' | 'note' | 'done';

/** A lettered option in a message, like "- (a) one per application". */
export type ThreadOption = { letter: string; label: string };

/** The parts of a thread its state is worked out from. */
type ThreadMessages = {
  messages: { id?: string; author?: string; body: string }[];
  /** True when the reviewer's last message hasn't been sent to the agent yet. */
  isUnsent?: boolean;
};

/** The agent's latest options on a thread, and the reviewer's answer to them. */
export type OptionAnswer = {
  /** The message that asks. */
  ask: string;
  options: ThreadOption[];
  chosen?: ThreadOption;
  /** The ID of the reviewer's answer. */
  answerId?: string;
  /** Whether the answer is the thread's last message and hasn't been sent yet. */
  isPending: boolean;
};

const OPTION_LINE = /^\s*[-*]\s*\(([a-z])\)\s*(.+)$/;

const isUser = (author?: string) => author?.trim() === 'User';

/** Whether a message only acknowledges the one before it, like "✓". */
export function isAck(body: string): boolean {
  return ['✓', '✔', '👍'].includes(body.trim());
}

/** Gets the lettered options in a message body. */
export function parseOptions(body: string): ThreadOption[] {
  return body.split('\n').flatMap((line) => {
    const match = OPTION_LINE.exec(line);
    return match?.[1] && match[2] ? [{ letter: match[1], label: match[2].trim() }] : [];
  });
}

/** Whether a message asks the reader something: it has lettered options or a question mark outside code. */
export function asksSomething(body: string): boolean {
  if (parseOptions(body).length > 0) return true;
  const prose = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  return prose.includes('?');
}

/** Gets where a thread stands for the reviewer. */
export function threadState(thread: ThreadMessages): ThreadState {
  const last = thread.messages.at(-1);
  if (!last || isUser(last.author)) return 'with-agent';
  if (asksSomething(last.body)) return 'needs-you';
  return thread.messages.some((message) => isUser(message.author)) ? 'done' : 'note';
}

/** Gets the agent's latest options on a thread and the reviewer's answer. If the agent gave no options, returns undefined. */
export function optionAnswer(thread: ThreadMessages): OptionAnswer | undefined {
  const askIndex = thread.messages
    .map((message) => !isUser(message.author) && parseOptions(message.body).length > 0)
    .lastIndexOf(true);
  const ask = thread.messages[askIndex];
  if (!ask) return undefined;
  const options = parseOptions(ask.body);
  const answer = thread.messages
    .slice(askIndex + 1)
    .filter((message) => isUser(message.author))
    .at(-1);
  const letter = /^\(?([a-z])\)?(?:\W|$)/i.exec(answer?.body.trim() ?? '')?.[1]?.toLowerCase();
  return {
    ask: ask.body,
    options,
    chosen: options.find((option) => option.letter === letter),
    answerId: answer?.id,
    isPending:
      answer !== undefined && answer === thread.messages.at(-1) && thread.isUnsent === true,
  };
}

/** Gets the option the reviewer picked. If they haven't answered with a single letter, returns undefined. */
export function chosenOption(thread: ThreadMessages): ThreadOption | undefined {
  return optionAnswer(thread)?.chosen;
}

/** Whether the reviewer picked an option that hasn't been sent to the agent yet. */
export function isAnswerPending(thread: ThreadMessages): boolean {
  return (
    thread.isUnsent === true &&
    threadState(thread) === 'with-agent' &&
    chosenOption(thread) !== undefined
  );
}

/** Gets a one-line summary of a message. If it only acknowledges, returns "Acknowledged". */
export function summaryOf(body: string): string {
  return isAck(body) ? 'Acknowledged' : firstLine(body);
}

/** Gets the first non-blank line of a message, without bold or code marks. */
export function firstLine(body: string): string {
  return (body.split('\n').find((line) => line.trim()) ?? '').replace(/[*`]/g, '').trim();
}

/**
 * Whether a thread needs nothing more from the reviewer in the given comment style: the agent
 * acted on it, or, in Decisions, the reviewer picked an option and sent it. If the style is classic, returns false.
 */
export function isSettled(
  thread: ThreadMessages,
  style: 'classic' | 'inbox' | 'decisions',
): boolean {
  if (style === 'classic') return false;
  const state = threadState(thread);
  return (
    state === 'done' ||
    (style === 'decisions' &&
      state === 'with-agent' &&
      chosenOption(thread) !== undefined &&
      !thread.isUnsent)
  );
}

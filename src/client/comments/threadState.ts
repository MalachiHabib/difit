import { isReviewer } from '../../utils/reviewProtocol';

/** A lettered option in a message, like "- (a) one per order". */
export type ThreadOption = { letter: string; label: string };

/** The parts of a thread the helpers below read. */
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

/** Gets the agent's latest options on a thread and the reviewer's answer. If the agent gave no options, returns undefined. */
export function optionAnswer(thread: ThreadMessages): OptionAnswer | undefined {
  const askIndex = thread.messages
    .map((message) => !isReviewer(message.author) && parseOptions(message.body).length > 0)
    .lastIndexOf(true);
  const ask = thread.messages[askIndex];
  if (!ask) return undefined;
  const options = parseOptions(ask.body);
  const answer = thread.messages
    .slice(askIndex + 1)
    .filter((message) => isReviewer(message.author))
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

/** Gets the first non-blank line of a message, without bold or code marks. */
export function firstLine(body: string): string {
  return (body.split('\n').find((line) => line.trim()) ?? '').replace(/[*`]/g, '').trim();
}

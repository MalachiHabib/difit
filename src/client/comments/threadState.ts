import { isReviewer } from '../../utils/reviewProtocol';

export type ThreadOption = { letter: string; label: string };

type ThreadMessages = {
  messages: { id?: string; author?: string; body: string }[];
  isUnsent?: boolean;
};

export type OptionAnswer = {
  ask: string;
  options: ThreadOption[];
  chosen?: ThreadOption;
  answerId?: string;
  isPending: boolean;
};

const OPTION_LINE = /^\s*[-*]\s*\(([a-z])\)\s*(.+)$/;

export function isAck(body: string): boolean {
  return ['✓', '✔', '👍'].includes(body.trim());
}

export function parseOptions(body: string): ThreadOption[] {
  return body.split('\n').flatMap((line) => {
    const match = OPTION_LINE.exec(line);
    return match?.[1] && match[2] ? [{ letter: match[1], label: match[2].trim() }] : [];
  });
}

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

export function firstLine(body: string): string {
  return (body.split('\n').find((line) => line.trim()) ?? '').replace(/[*`]/g, '').trim();
}

import { Command, Option } from 'commander';

import {
  detectAgentName,
  type Handoff,
  type ReviewSubmissions,
  type TakenQuestions,
} from '../review/agentStatus.js';
import { EXAMPLE_COMMENTS } from '../review/commentInput.js';
import { WHOLE_REVIEW } from '../review/comments.js';
import type { ReviewContents } from '../review/model.js';

import {
  callReview,
  failCommand,
  jsonOption,
  type JsonOption,
  readReviewText,
  reviewOption,
} from './reviewClient.js';
import { detectStdinSource, parseCommentJson, readStdin } from './utils.js';

const howToAnswer = (review: string) =>
  [
    `Answer with: reins look answer --review ${review} <id> "<markdown>" (or on stdin).`,
    "Show it rather than describe it: a ```mermaid diagram, or a line that is only `path:from-to`, which reins draws as that code. Don't change any code; the reviewer sends a comment when they want it built.",
  ].join('\n');

const COMMENT_SHAPE = `
Comment JSON is one object, or an array like this one:
[
${EXAMPLE_COMMENTS.map((comment) => `  ${JSON.stringify(comment)}`).join(',\n')}
]

A "line" is a number or a { start, end } range, on the "new" or "old" side of the diff.
"filePath": "${WHOLE_REVIEW}" is for the whole review. A reply without a threadId goes to the thread at
its filePath and position. Check "warnings" in the output: it names comments on no line of the review.`;

const WAIT_SHAPE = `
With --json, prints one object:
  event      "sent", "question" (asked before sending) or "closed" (exit code 2)
  after      the send number to pass to --after next time
  threads    after a send, every thread, as in \`reins comment get --format json\`
  held       code still being designed with the reviewer: don't change it yet
  questions  design questions, each with its id and place: answer with \`reins look answer\`
  commit     null, or { action: "propose" | "commit" | "push", message, notes }`;

type WaitResult = Handoff & {
  event: 'sent' | 'question' | 'closed';
  after: number;
  questions: TakenQuestions['questions'];
};

const NOTHING_SENT: Handoff = { threads: [], held: [], commit: null };

const print = (result: unknown) => console.log(JSON.stringify(result));

async function readCommentJson(): Promise<string> {
  if (detectStdinSource() === 'tty') {
    throw new Error('Provide comment JSON as an argument or via stdin');
  }
  const json = await readStdin();
  if (!json.trim()) throw new Error('No comment JSON received from stdin');
  return json;
}

type WaitOptions = {
  review: string;
  after?: number;
  interval: number;
  agent?: string;
} & JsonOption;

async function wait({ review, interval, ...options }: WaitOptions): Promise<void> {
  const name = options.agent?.trim() || detectAgentName() || '';
  const readState = () =>
    callReview<ReviewSubmissions>(review, `/api/sends?agent=${encodeURIComponent(name)}`);

  const { count } = await readState();
  const after = options.after ?? count;
  if (count <= after) {
    await callReview(review, '/api/sends/done', 'POST', { after: options.after });
  }

  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, interval));
    let state: ReviewSubmissions;
    try {
      state = await readState();
    } catch {
      const closed: WaitResult = { event: 'closed', after, questions: [], ...NOTHING_SENT };
      if (options.json) print(closed);
      else console.log(`Review ${review} is closed.`);
      process.exitCode = 2;
      return;
    }
    const isSent = state.count > after;
    const hasQuestions = Boolean(state.questions);
    if (options.json && (isSent || hasQuestions)) {
      const handoff = isSent ? await callReview<Handoff>(review, '/api/handoff') : NOTHING_SENT;
      const { questions } = await callReview<TakenQuestions>(review, '/api/looks/take', 'POST');
      const event = isSent ? 'sent' : 'question';
      print({
        event,
        after: isSent ? state.count : after,
        questions,
        ...handoff,
      } satisfies WaitResult);
      return;
    }
    if (hasQuestions) {
      const { text } = await callReview<TakenQuestions>(review, '/api/looks/take', 'POST');
      console.log(`${text}\n\n${howToAnswer(review)}`);
    }
    if (isSent) {
      const text = await readReviewText(review);
      console.log(text.trim() ? text : 'No comments.');
      console.log(`Send #${state.count}. Wait for the next one with --after ${state.count}.`);
    } else if (hasQuestions) {
      console.log(`Nothing was sent. Wait again with --after ${after}.`);
    }
    if (isSent || hasQuestions) return;
  }
}

async function remove(review: string, ids: string[]): Promise<void> {
  const resolved: string[] = [];
  const errors: { threadId: string; error: string }[] = [];
  for (const threadId of ids) {
    try {
      await callReview(review, `/api/comments/${encodeURIComponent(threadId)}`, 'DELETE');
      resolved.push(threadId);
    } catch (error) {
      errors.push({ threadId, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  }
  print({ success: errors.length === 0, resolved, errors });
  if (errors.length > 0) process.exit(1);
}

type ForReview = { review: string };

export function createCommentCommand(): Command {
  const comment = new Command('comment').description(
    'Add, retrieve, or resolve comments on an open review',
  );

  comment
    .command('add')
    .description('Add comments to an open review')
    .argument('[json]', 'comment JSON, an object or array (default: stdin)')
    .addOption(reviewOption())
    .addHelpText('after', COMMENT_SHAPE)
    .action(async (json: string | undefined, { review }: ForReview) => {
      try {
        const comments = parseCommentJson(json ?? (await readCommentJson()));
        const { ids, warnings } = await callReview<{ ids: string[]; warnings: string[] }>(
          review,
          '/api/comments',
          'POST',
          comments,
        );
        print({ success: true, count: comments.length, ids, warnings });
      } catch (error) {
        failCommand(error);
      }
    });

  comment
    .command('ack')
    .description('Mark comment threads as seen without replying, by thread ID or file:Lline')
    .argument('<threads...>', 'thread IDs or locations like src/app.ts:L42')
    .addOption(reviewOption())
    .option('--author <name>', 'who acknowledges, shown as "Seen by <name>"', 'Agent')
    .action(async (names: string[], { review, author }: ForReview & { author: string }) => {
      const { ids } = await callReview<{ ids: string[] }>(review, '/api/comments/ack', 'POST', {
        names,
        author,
      }).catch(failCommand);
      print({ success: true, acknowledged: ids });
    });

  comment
    .command('get')
    .description('Retrieve comments from an open review')
    .addOption(reviewOption())
    .addOption(
      new Option('--format <format>', 'output format').choices(['text', 'json']).default('text'),
    )
    .action(async ({ review, format }: ForReview & { format: string }) => {
      if (format === 'json') {
        print(await callReview<ReviewContents>(review, '/api/review').catch(failCommand));
        return;
      }
      const text = await readReviewText(review).catch(failCommand);
      if (text.trim()) console.log(text);
    });

  comment
    .command('wait')
    .description(
      'Wait until the reviewer presses "Send to agent", then print their comments. A chat message starting "Hide from the diff:" asks you to run `reins noise hide`.',
    )
    .addOption(reviewOption())
    .option('--after <send>', 'wait for a send after this send number', parseInt)
    .option(
      '--interval <ms>',
      'how often to check, in milliseconds',
      (value) => parseInt(value, 10),
      1500,
    )
    .option(
      '--agent <name>',
      'name to show as the agent, like "claude" or "codex" (default: $AI_AGENT)',
    )
    .addOption(jsonOption())
    .addHelpText('after', WAIT_SHAPE)
    .action((options: WaitOptions) =>
      wait(options).catch((error: unknown) => failCommand(error, options)),
    );

  comment
    .command('resolve')
    .alias('remove')
    .description('Resolve (remove) comment threads on an open review')
    .argument('<threadIds...>', 'thread IDs to resolve')
    .addOption(reviewOption())
    .action((ids: string[], { review }: ForReview) => remove(review, ids).catch(failCommand));

  return comment;
}

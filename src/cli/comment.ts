import { Command, Option } from 'commander';

import { detectAgentName } from '../utils/agentStatus.js';
import { parseCommentImportValue } from '../utils/commentImports.js';

import { detectStdinSource, fetchFromAgent, readStdin } from './utils.js';

interface CommentImportResponse {
  success?: boolean;
  importId?: string;
  count?: number;
  warnings?: string[];
}

type AckThread = {
  id: string;
  filePath: string;
  position: { side: 'old' | 'new'; line: number | { start: number; end: number } };
};

/** Formats a thread's place as file and end line, like "src/app.ts:L42". */
function threadLocation(thread: AckThread): string {
  const line =
    typeof thread.position.line === 'number' ? thread.position.line : thread.position.line.end;
  return `${thread.filePath}:L${line}`;
}

/** Tells the agent how to answer a design question, at the moment it has one. */
const howToAnswer = (port: number) =>
  [
    `Answer with: reins look answer --port ${port} <id> "<markdown>" (or on stdin).`,
    "Show it rather than describe it: a ```mermaid diagram, or a line that is only `path:from-to`, which reins draws as that code. Don't change any code; the reviewer sends a comment when they want it built.",
  ].join('\n');

function handleCommandError(error: unknown, port: number): never {
  if (error instanceof TypeError && error.message.includes('fetch failed')) {
    console.error(`Error: Cannot connect to reins server on port ${port}. Is the server running?`);
  } else {
    console.error(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
  process.exit(1);
}

async function parseCommentAddInput(json?: string): Promise<string> {
  if (typeof json === 'string') {
    return json;
  }

  if (detectStdinSource() === 'tty') {
    throw new Error('Provide comment JSON as an argument or via stdin');
  }

  const stdin = await readStdin();
  if (!stdin.trim()) {
    throw new Error('No comment JSON received from stdin');
  }

  return stdin;
}

export function createCommentCommand(): Command {
  const comment = new Command('comment').description(
    'Add, retrieve, or resolve comments on a running reins server',
  );

  comment
    .command('add')
    .description('Add comments to a running reins server')
    .argument('[json]', 'comment import JSON (object or array)')
    .requiredOption('--port <port>', 'port of the running reins server', parseInt)
    .action(async (json: string | undefined, opts: { port: number }) => {
      try {
        const input = await parseCommentAddInput(json);
        const imports = parseCommentImportValue(input);

        const response = await fetchFromAgent(`http://localhost:${opts.port}/api/comment-imports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(imports),
        });

        if (!response.ok) {
          const errorBody = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          console.error(`Error: ${errorBody.error ?? 'Failed to add comments'}`);
          process.exit(1);
        }

        const result = (await response.json()) as CommentImportResponse;
        console.log(
          JSON.stringify({
            success: result.success ?? true,
            importId: result.importId,
            count: result.count ?? imports.length,
            warnings: result.warnings ?? [],
          }),
        );
      } catch (error) {
        handleCommandError(error, opts.port);
      }
    });

  comment
    .command('ack')
    .description('Mark comment threads as seen without replying, by thread ID or file:Lline')
    .argument('<threads...>', 'thread IDs or locations like src/app.ts:L42')
    .requiredOption('--port <port>', 'port of the running reins server', parseInt)
    .option('--author <name>', 'who acknowledges, shown as "Seen by <name>"', 'Agent')
    .action(async (targets: string[], opts: { port: number; author: string }) => {
      try {
        const response = await fetchFromAgent(`http://localhost:${opts.port}/api/comments-json`);
        if (!response.ok) throw new Error('Failed to retrieve comments');
        const { threads = [] } = (await response.json()) as { threads?: AckThread[] };

        const matched = targets.map((target) => ({
          target,
          thread: threads.find(
            (thread) => thread.id === target || threadLocation(thread) === target,
          ),
        }));
        const missing = matched.filter(({ thread }) => !thread).map(({ target }) => target);
        if (missing.length > 0) throw new Error(`No thread found for: ${missing.join(', ')}`);

        const imports = matched.flatMap(({ thread }) =>
          thread
            ? [
                {
                  type: 'reply' as const,
                  threadId: thread.id,
                  filePath: thread.filePath,
                  position: thread.position,
                  author: opts.author,
                  body: '✓',
                },
              ]
            : [],
        );
        const added = await fetchFromAgent(`http://localhost:${opts.port}/api/comment-imports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(imports),
        });
        if (!added.ok) throw new Error('Failed to acknowledge comments');
        console.log(
          JSON.stringify({ success: true, acknowledged: imports.map((i) => i.threadId) }),
        );
      } catch (error) {
        handleCommandError(error, opts.port);
      }
    });

  comment
    .command('get')
    .description('Retrieve comments from a running reins server')
    .requiredOption('--port <port>', 'port of the running reins server', parseInt)
    .addOption(
      new Option('--format <format>', 'output format').choices(['text', 'json']).default('text'),
    )
    .action(async (opts: { port: number; format: string }) => {
      try {
        const endpoint = opts.format === 'json' ? '/api/comments-json' : '/api/comments-output';
        const response = await fetchFromAgent(`http://localhost:${opts.port}${endpoint}`);

        if (!response.ok) {
          console.error('Error: Failed to retrieve comments');
          process.exit(1);
        }

        if (opts.format === 'json') {
          const data: unknown = await response.json();
          console.log(JSON.stringify(data));
        } else {
          const text = await response.text();
          if (text.trim()) {
            console.log(text);
          }
        }
      } catch (error) {
        handleCommandError(error, opts.port);
      }
    });

  comment
    .command('wait')
    .description(
      'Wait until the reviewer presses "Send to agent", then print their comments. A chat message starting "Hide from the diff:" asks you to run `reins noise hide`.',
    )
    .requiredOption('--port <port>', 'port of the running reins server', parseInt)
    .option('--after <send>', 'wait for a send after this send number', parseInt)
    .option('--interval <ms>', 'how often to check, in milliseconds', parseInt, 1500)
    .option(
      '--agent <name>',
      'name to show as the agent, like "claude" or "codex" (default: $AI_AGENT)',
    )
    .action(async (opts: { port: number; after?: number; interval: number; agent?: string }) => {
      const base = `http://localhost:${opts.port}`;
      const agentName = opts.agent?.trim() || detectAgentName();
      const submissionsUrl = `${base}/api/review-submissions?agent=1${
        agentName ? `&name=${encodeURIComponent(agentName)}` : ''
      }`;
      const readState = async () => {
        const response = await fetch(submissionsUrl);
        if (!response.ok) throw new Error('This reins server has no "Send to agent" support');
        const state = (await response.json()) as { count: number; questions?: number };
        return { sends: state.count, questions: state.questions ?? 0 };
      };

      let after = opts.after;
      try {
        const { sends } = await readState();
        after ??= sends;
        // Waiting again means the agent has finished its turn, unless a send is already queued.
        // With --after it has also dealt with that send, so the round is ready to review.
        if (sends <= after) {
          await fetch(`${base}/api/review-submissions/idle`, {
            method: 'POST',
            ...(opts.after !== undefined && {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ after: opts.after }),
            }),
          });
        }
      } catch (error) {
        handleCommandError(error, opts.port);
      }

      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, opts.interval));
        let state: Awaited<ReturnType<typeof readState>>;
        try {
          state = await readState();
        } catch {
          console.log(`reins on port ${opts.port} has stopped; the review is over.`);
          process.exitCode = 2;
          return;
        }
        const { sends, questions } = state;
        if (questions > 0) {
          const taken = await fetch(`${base}/api/looks/take`, { method: 'POST' });
          const { text } = (await taken.json()) as { text: string };
          console.log(`${text}\n\n${howToAnswer(opts.port)}`);
        }
        if (sends > after) {
          const text = await (await fetch(`${base}/api/comments-output`)).text();
          console.log(text.trim() ? text : 'No comments.');
          console.log(`Send #${sends}. Wait for the next one with --after ${sends}.`);
        } else if (questions > 0) {
          console.log(`Nothing was sent. Wait again with --after ${after}.`);
        }
        if (questions > 0 || sends > after) return;
      }
    });

  comment
    .command('resolve')
    .alias('remove')
    .description('Resolve (remove) comment threads on a running reins server')
    .argument('<threadIds...>', 'thread IDs to resolve')
    .requiredOption('--port <port>', 'port of the running reins server', parseInt)
    .action(async (threadIds: string[], opts: { port: number }) => {
      try {
        const results = await Promise.all(
          threadIds.map(
            async (
              threadId,
            ): Promise<{
              threadId: string;
              status: 'resolved' | 'notFound' | 'error';
              error?: string;
            }> => {
              const response = await fetchFromAgent(
                `http://localhost:${opts.port}/api/comments/${encodeURIComponent(threadId)}`,
                { method: 'DELETE' },
              );

              if (response.ok) {
                return { threadId, status: 'resolved' };
              }

              if (response.status === 404) {
                return { threadId, status: 'notFound' };
              }

              const errorBody = (await response.json().catch(() => ({}))) as {
                error?: string;
              };
              return {
                threadId,
                status: 'error',
                error: errorBody.error ?? `Failed to resolve thread ${threadId}`,
              };
            },
          ),
        );

        const resolved = results.filter((r) => r.status === 'resolved').map((r) => r.threadId);
        const notFound = results.filter((r) => r.status === 'notFound').map((r) => r.threadId);
        const errors = results
          .filter((r) => r.status === 'error')
          .map((r) => ({
            threadId: r.threadId,
            error: r.error ?? `Failed to resolve thread ${r.threadId}`,
          }));

        console.log(
          JSON.stringify({
            success: notFound.length === 0 && errors.length === 0,
            resolved,
            notFound,
            errors,
          }),
        );
        if (notFound.length > 0 || errors.length > 0) {
          process.exit(1);
        }
      } catch (error) {
        handleCommandError(error, opts.port);
      }
    });

  return comment;
}

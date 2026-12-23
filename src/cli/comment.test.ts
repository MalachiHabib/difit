import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { createCommentCommand } from './comment.js';

describe('createCommentCommand', () => {
  const command = createCommentCommand();

  it('creates a command named "comment"', () => {
    expect(command.name()).toBe('comment');
  });

  it('has "add", "get", and "resolve" subcommands', () => {
    const subcommandNames = command.commands.map((c) => c.name());
    expect(subcommandNames).toContain('add');
    expect(subcommandNames).toContain('get');
    expect(subcommandNames).toContain('resolve');
  });

  describe('add subcommand', () => {
    const addCommand = command.commands.find((c) => c.name() === 'add')!;

    it('requires --review option', () => {
      const reviewOption = addCommand.options.find((o) => o.long === '--review');
      expect(reviewOption).toBeDefined();
      expect(reviewOption?.mandatory).toBe(true);
    });

    it('accepts optional json argument', () => {
      const args = addCommand.registeredArguments;
      expect(args).toHaveLength(1);
      expect(args[0].name()).toBe('json');
      expect(args[0].required).toBe(false);
    });
  });

  describe('get subcommand', () => {
    const getCommand = command.commands.find((c) => c.name() === 'get')!;

    it('requires --review option', () => {
      const reviewOption = getCommand.options.find((o) => o.long === '--review');
      expect(reviewOption).toBeDefined();
      expect(reviewOption?.mandatory).toBe(true);
    });

    it('has --format option with choices', () => {
      const formatOption = getCommand.options.find((o) => o.long === '--format');
      expect(formatOption).toBeDefined();
      expect(formatOption?.defaultValue).toBe('text');
      expect(formatOption?.argChoices).toEqual(['text', 'json']);
    });
  });

  describe('resolve subcommand', () => {
    const resolveCommand = command.commands.find((c) => c.name() === 'resolve')!;

    it('has "remove" alias', () => {
      expect(resolveCommand.aliases()).toContain('remove');
    });

    it('requires --review option', () => {
      const reviewOption = resolveCommand.options.find((o) => o.long === '--review');
      expect(reviewOption).toBeDefined();
      expect(reviewOption?.mandatory).toBe(true);
    });

    it('accepts variadic threadIds argument', () => {
      const args = resolveCommand.registeredArguments;
      expect(args).toHaveLength(1);
      expect(args[0].name()).toBe('threadIds');
      expect(args[0].required).toBe(true);
      expect(args[0].variadic).toBe(true);
    });
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain' },
  });
}

describe('comment subcommand integration', () => {
  const originalFetch = globalThis.fetch;
  let mockFetch: ReturnType<typeof vi.fn<typeof fetch>>;
  let originalProcessExit: typeof process.exit;
  let consoleOutput: string[];
  let consoleErrors: string[];

  beforeEach(() => {
    mockFetch = vi.fn<typeof fetch>();
    globalThis.fetch = mockFetch;
    vi.stubEnv('AI_AGENT', '');
    vi.stubEnv('CLAUDECODE', '');
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', '');

    originalProcessExit = process.exit;
    process.exit = vi.fn() as any;

    consoleOutput = [];
    consoleErrors = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      consoleOutput.push(args.join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      consoleErrors.push(args.join(' '));
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.exit = originalProcessExit;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('add', () => {
    it('sends comment imports to the server', async () => {
      mockFetch.mockResolvedValue(jsonResponse({ success: true, importId: 'abc123', count: 1 }));

      const command = createCommentCommand();
      await command.parseAsync([
        'node',
        'reins',
        'add',
        '--review',
        'a1b2',
        '{"type":"thread","filePath":"test.ts","position":{"side":"new","line":1},"body":"Test"}',
      ]);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/comment-imports',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      expect(consoleOutput[0]).toContain('"success":true');
    });

    it('validates JSON before sending', async () => {
      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'add', '--review', 'a1b2', 'not-valid-json']);

      expect(mockFetch).not.toHaveBeenCalled();
      expect(consoleErrors[0]).toContain('Error:');
      expect(process.exit).toHaveBeenCalledWith(1);
    });

    it('handles server error response', async () => {
      mockFetch.mockResolvedValue(jsonResponse({ error: 'Bad request' }, 400));

      const command = createCommentCommand();
      await command.parseAsync([
        'node',
        'reins',
        'add',
        '--review',
        'a1b2',
        '{"type":"thread","filePath":"test.ts","position":{"side":"new","line":1},"body":"Test"}',
      ]);

      expect(consoleErrors[0]).toContain('Bad request');
      expect(process.exit).toHaveBeenCalledWith(1);
    });

    it('handles connection error', async () => {
      const fetchError = new TypeError('fetch failed');
      mockFetch.mockRejectedValue(fetchError);

      const command = createCommentCommand();
      await command.parseAsync([
        'node',
        'reins',
        'add',
        '--review',
        'a1b2',
        '{"type":"thread","filePath":"test.ts","position":{"side":"new","line":1},"body":"Test"}',
      ]);

      expect(consoleErrors[0]).toContain('Cannot connect');
      expect(consoleErrors[0]).toContain('4960');
      expect(process.exit).toHaveBeenCalledWith(1);
    });
  });

  describe('wait', () => {
    it('reports the agent idle, then prints the comments once the send count passes the one at start', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ count: 1 }))
        .mockResolvedValueOnce(jsonResponse({ count: 1, working: false }))
        .mockResolvedValueOnce(jsonResponse({ count: 1 }))
        .mockResolvedValueOnce(jsonResponse({ count: 2 }))
        .mockResolvedValueOnce(textResponse('Comments output text'));

      await createCommentCommand().parseAsync([
        'node',
        'reins',
        'wait',
        '--review',
        'a1b2',
        '--interval',
        '0',
      ]);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/review-submissions/idle',
        {
          method: 'POST',
        },
      );
      expect(mockFetch).toHaveBeenLastCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/comments-output',
      );
      expect(consoleOutput).toEqual([
        'Comments output text',
        'Send #2. Wait for the next one with --after 2.',
      ]);
    });

    it('returns a send that happened before it started when given --after, leaving the agent working', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ count: 3 }))
        .mockResolvedValueOnce(jsonResponse({ count: 3 }))
        .mockResolvedValueOnce(textResponse(''));

      await createCommentCommand().parseAsync([
        'node',
        'reins',
        'wait',
        '--review',
        'a1b2',
        '--after',
        '2',
        '--interval',
        '0',
      ]);

      expect(mockFetch).not.toHaveBeenCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/review-submissions/idle',
        expect.anything(),
      );
      expect(consoleOutput).toEqual([
        'No comments.',
        'Send #3. Wait for the next one with --after 3.',
      ]);
    });

    it('says which send it has dealt with when it waits again with --after', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ count: 2 }))
        .mockResolvedValueOnce(jsonResponse({ count: 2, working: false }))
        .mockRejectedValueOnce(new TypeError('fetch failed'));

      await createCommentCommand().parseAsync([
        'node',
        'reins',
        'wait',
        '--review',
        'a1b2',
        '--after',
        '2',
        '--interval',
        '0',
      ]);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/review-submissions/idle',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ after: 2 }),
        },
      );
    });

    it('names the agent on each poll when --agent is given', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ count: 0 }))
        .mockResolvedValueOnce(jsonResponse({ count: 0, working: false }))
        .mockRejectedValueOnce(new TypeError('fetch failed'));

      await createCommentCommand().parseAsync([
        'node',
        'reins',
        'wait',
        '--review',
        'a1b2',
        '--agent',
        'pi',
        '--interval',
        '0',
      ]);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/review-submissions?agent=1&name=pi',
      );
      process.exitCode = undefined;
    });

    it('exits with code 2 when the server stops while waiting', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ count: 0 }))
        .mockResolvedValueOnce(jsonResponse({ count: 0, working: false }))
        .mockRejectedValueOnce(new TypeError('fetch failed'));

      await createCommentCommand().parseAsync([
        'node',
        'reins',
        'wait',
        '--review',
        'a1b2',
        '--interval',
        '0',
      ]);

      expect(consoleOutput[0]).toContain('is closed');
      expect(process.exitCode).toBe(2);
      process.exitCode = undefined;
    });
  });

  describe('get', () => {
    it('fetches comments in text format by default', async () => {
      mockFetch.mockResolvedValue(textResponse('Comments output text'));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'get', '--review', 'a1b2']);

      expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:4960/r/a1b2/api/comments-output');
      expect(consoleOutput[0]).toBe('Comments output text');
    });

    it('fetches comments in json format', async () => {
      mockFetch.mockResolvedValue(jsonResponse({ threads: [{ id: '1' }] }));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'get', '--review', 'a1b2', '--format', 'json']);

      expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:4960/r/a1b2/api/comments-json');
      expect(consoleOutput[0]).toContain('"threads"');
    });

    it('handles connection error', async () => {
      mockFetch.mockRejectedValue(new TypeError('fetch failed'));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'get', '--review', 'a1b2']);

      expect(consoleErrors[0]).toContain('Cannot connect');
      expect(process.exit).toHaveBeenCalledWith(1);
    });

    it('names the agent on the request when it runs inside one', async () => {
      vi.stubEnv('AI_AGENT', 'pi');
      mockFetch.mockResolvedValue(textResponse('Comments output text'));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'get', '--review', 'a1b2']);

      expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:4960/r/a1b2/api/comments-output', {
        headers: { 'x-reins-agent': 'pi' },
      });
    });

    it('handles empty text output silently', async () => {
      mockFetch.mockResolvedValue(textResponse('  '));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'get', '--review', 'a1b2']);

      expect(consoleOutput).toHaveLength(0);
    });
  });

  describe('ack', () => {
    const threads = {
      threads: [
        { id: 'abc123', filePath: 'src/a.ts', position: { side: 'new', line: 42 } },
        {
          id: 'def456',
          filePath: 'src/b.ts',
          position: { side: 'new', line: { start: 3, end: 5 } },
        },
      ],
    };

    it('replies with a tick on threads found by ID or by file and end line', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(threads))
        .mockResolvedValueOnce(jsonResponse({ success: true }));

      await createCommentCommand().parseAsync([
        'node',
        'reins',
        'ack',
        '--review',
        'a1b2',
        '--author',
        'Claude',
        'abc123',
        'src/b.ts:L5',
      ]);

      const [url, init] = mockFetch.mock.calls[1] ?? [];
      expect(url).toBe('http://127.0.0.1:4960/r/a1b2/api/comment-imports');
      expect(JSON.parse(String(init?.body))).toEqual([
        {
          type: 'reply',
          threadId: 'abc123',
          filePath: 'src/a.ts',
          position: { side: 'new', line: 42 },
          author: 'Claude',
          body: '✓',
        },
        {
          type: 'reply',
          threadId: 'def456',
          filePath: 'src/b.ts',
          position: { side: 'new', line: { start: 3, end: 5 } },
          author: 'Claude',
          body: '✓',
        },
      ]);
      expect(consoleOutput[0]).toBe(
        JSON.stringify({ success: true, acknowledged: ['abc123', 'def456'] }),
      );
    });

    it('exits with an error when a thread is not found', async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(threads));

      await createCommentCommand().parseAsync(['node', 'reins', 'ack', '--review', 'a1b2', 'nope']);

      expect(process.exit).toHaveBeenCalledWith(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('resolve', () => {
    it('sends DELETE requests for each thread ID', async () => {
      mockFetch.mockResolvedValue(jsonResponse({ success: true, threadId: 'abc123', version: 2 }));

      const command = createCommentCommand();
      await command.parseAsync([
        'node',
        'reins',
        'resolve',
        '--review',
        'a1b2',
        'abc123',
        'def456',
      ]);

      expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:4960/r/a1b2/api/comments/abc123', {
        method: 'DELETE',
      });
      expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:4960/r/a1b2/api/comments/def456', {
        method: 'DELETE',
      });
      expect(consoleOutput[0]).toBe(
        JSON.stringify({
          success: true,
          resolved: ['abc123', 'def456'],
          notFound: [],
          errors: [],
        }),
      );
      expect(process.exit).not.toHaveBeenCalled();
    });

    it('works via the remove alias', async () => {
      mockFetch.mockResolvedValue(jsonResponse({ success: true, threadId: 'abc123', version: 2 }));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'remove', '--review', 'a1b2', 'abc123']);

      expect(mockFetch).toHaveBeenCalledWith('http://127.0.0.1:4960/r/a1b2/api/comments/abc123', {
        method: 'DELETE',
      });
      expect(consoleOutput[0]).toContain('"success":true');
    });

    it('URL-encodes thread IDs', async () => {
      mockFetch.mockResolvedValue(jsonResponse({ success: true }));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'resolve', '--review', 'a1b2', 'a/b c']);

      expect(mockFetch).toHaveBeenCalledWith(
        'http://127.0.0.1:4960/r/a1b2/api/comments/a%2Fb%20c',
        {
          method: 'DELETE',
        },
      );
    });

    it('reports unknown thread IDs and exits with an error', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ success: true, threadId: 'abc123', version: 2 }))
        .mockResolvedValueOnce(jsonResponse({ error: 'Thread not found: missing' }, 404));

      const command = createCommentCommand();
      await command.parseAsync([
        'node',
        'reins',
        'resolve',
        '--review',
        'a1b2',
        'abc123',
        'missing',
      ]);

      expect(consoleOutput[0]).toBe(
        JSON.stringify({
          success: false,
          resolved: ['abc123'],
          notFound: ['missing'],
          errors: [],
        }),
      );
      expect(process.exit).toHaveBeenCalledWith(1);
    });

    it('collects server errors without dropping remaining thread IDs', async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ error: 'Internal error' }, 500))
        .mockResolvedValueOnce(jsonResponse({ success: true, threadId: 'def456', version: 2 }));

      const command = createCommentCommand();
      await command.parseAsync([
        'node',
        'reins',
        'resolve',
        '--review',
        'a1b2',
        'abc123',
        'def456',
      ]);

      expect(consoleOutput[0]).toBe(
        JSON.stringify({
          success: false,
          resolved: ['def456'],
          notFound: [],
          errors: [{ threadId: 'abc123', error: 'Internal error' }],
        }),
      );
      expect(process.exit).toHaveBeenCalledWith(1);
    });

    it('handles connection error', async () => {
      mockFetch.mockRejectedValue(new TypeError('fetch failed'));

      const command = createCommentCommand();
      await command.parseAsync(['node', 'reins', 'resolve', '--review', 'a1b2', 'abc123']);

      expect(consoleErrors[0]).toContain('Cannot connect');
      expect(consoleErrors[0]).toContain('4960');
      expect(process.exit).toHaveBeenCalledWith(1);
    });
  });
});

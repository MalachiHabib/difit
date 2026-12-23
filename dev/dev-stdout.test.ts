import { describe, expect, it, vi } from 'vitest';

import { createCliStdoutProxy } from './dev-stdout.js';

describe('createCliStdoutProxy', () => {
  it('detects the CLI server URL across chunks and hides only that line', () => {
    const onServerUrl = vi.fn();
    const output: string[] = [];
    const proxy = createCliStdoutProxy({
      onServerUrl,
      onOutput: (text: string) => output.push(text),
    });

    proxy.push('\n🚀 Review open on http://127.0.0.1:4970/r/a1b2\n📋 Rev');
    proxy.push('iewing: HEAD\n💡 Use --open to automatically open browser\n');
    proxy.push('\n👋 Shutting down reins server...\n\n📝 Comments from review session:\n');
    proxy.push('==================================================\n');
    proxy.push('src/index.ts:L10\nFix this edge case\n');
    proxy.push('==================================================\nTotal comments: 1\n');
    proxy.flush();

    expect(onServerUrl).toHaveBeenCalledWith('http://127.0.0.1:4970/r/a1b2');
    expect(output.join('')).toBe(
      '📋 Reviewing: HEAD\n' +
        '💡 Use --open to automatically open browser\n' +
        '\n👋 Shutting down reins server...\n\n📝 Comments from review session:\n' +
        '==================================================\n' +
        'src/index.ts:L10\nFix this edge case\n' +
        '==================================================\n' +
        'Total comments: 1\n',
    );
  });

  it('drops the leading blank line that only belongs to the hidden server URL', () => {
    const output: string[] = [];
    const proxy = createCliStdoutProxy({
      onServerUrl: vi.fn(),
      onOutput: (text: string) => output.push(text),
    });

    proxy.push('\n🚀 Review open on http://127.0.0.1:4970/r/a1b2\n📋 Reviewing: HEAD\n');
    proxy.flush();

    expect(output).toEqual(['📋 Reviewing: HEAD\n']);
  });

  it('preserves later lines that repeat the startup message', () => {
    const output: string[] = [];
    const proxy = createCliStdoutProxy({
      onServerUrl: vi.fn(),
      onOutput: (text: string) => output.push(text),
    });

    proxy.push('\n🚀 Review open on http://127.0.0.1:4970/r/a1b2\n');
    proxy.push('📝 Comments from review session:\n');
    proxy.push('🚀 Review open on http://127.0.0.1:4970/r/a1b2\n');
    proxy.flush();

    expect(output).toEqual([
      '📝 Comments from review session:\n',
      '🚀 Review open on http://127.0.0.1:4970/r/a1b2\n',
    ]);
  });
});

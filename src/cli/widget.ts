import { resolve } from 'node:path';

import { Command } from 'commander';

import { loadWidgetFiles } from '../server/widgetFiles.js';
import type { ReviewWidget } from '../types/diff.js';

import { fetchFromAgent } from './utils.js';

type MermaidParser = (source: string) => Promise<unknown>;

let mermaidParserPromise: Promise<MermaidParser> | null = null;

// Mermaid sanitizes labels with DOMPurify, which needs a DOM, so give Node a happy-dom window first.
async function loadMermaidParser(): Promise<MermaidParser> {
  const { Window } = await import('happy-dom');
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document });
  const { default: mermaid } = await import('mermaid');
  return (source) => mermaid.parse(source);
}

/** Checks Mermaid diagram text with Mermaid's own parser. If the text is invalid, returns the parse error, otherwise null. */
async function checkMermaid(source: string): Promise<string | null> {
  mermaidParserPromise ??= loadMermaidParser();
  const parse = await mermaidParserPromise;
  try {
    await parse(source);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Checks LikeC4 model text with LikeC4's own parser. If the text is invalid, returns the errors with line numbers, otherwise null. */
async function checkLikeC4(source: string): Promise<string | null> {
  const { fromSource } = await import('@likec4/language-services');
  const likec4 = await fromSource(source);
  try {
    if (!likec4.hasErrors()) return null;
    return likec4
      .getErrors()
      .map((error) => `line ${error.line + 1}: ${error.message}`)
      .join('; ');
  } finally {
    await likec4.dispose();
  }
}

const CHECKERS: Record<string, (source: string) => Promise<string | null>> = {
  mermaid: checkMermaid,
  likec4: checkLikeC4,
};

/** Checks each widget file loads and its diagrams parse. Returns one line per problem, or an empty array. */
export async function checkWidgetFiles(paths: string[]): Promise<string[]> {
  const problems: string[] = [];
  for (const path of paths) {
    let widgets: ReviewWidget[];
    try {
      widgets = loadWidgetFiles([path]);
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
      continue;
    }
    for (const [index, widget] of widgets.entries()) {
      const check = CHECKERS[widget.type];
      if (!check) continue;
      const error = await check(widget.source);
      if (error) {
        const label = widget.title ? `"${widget.title}"` : `#${index + 1}`;
        problems.push(`${path}: widget ${label}: ${error}`);
      }
    }
  }
  return problems;
}

export function createWidgetCommand(): Command {
  const widget = new Command('widget').description('Work with review overview widgets');

  widget
    .command('check')
    .description(
      'Check widget files (.mmd, .mermaid, .c4, .likec4, .html, .md or JSON) load and their Mermaid and LikeC4 diagrams parse',
    )
    .argument('<files...>', 'widget files to check')
    .action(async (files: string[]) => {
      const problems = await checkWidgetFiles(files);
      if (problems.length > 0) {
        console.error(problems.join('\n\n'));
        process.exit(1);
      }
      console.log(`OK: ${files.length} widget file(s) valid`);
    });

  widget
    .command('attach')
    .description(
      'Attach widget files to a running review, like --widget-file at launch. Edits to an attached file show by themselves.',
    )
    .argument('<files...>', 'widget files to attach')
    .requiredOption('--port <port>', 'port of the running reins server', parseInt)
    .action(async (files: string[], opts: { port: number }) => {
      try {
        const response = await fetchFromAgent(`http://localhost:${opts.port}/api/widget-files`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paths: files.map((file) => resolve(file)) }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          attached?: string[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error ?? 'Failed to attach widget files');
        console.log(JSON.stringify({ success: true, attached: result.attached ?? [] }));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error(
          message.includes('fetch failed')
            ? `Error: Cannot connect to reins server on port ${opts.port}. Is the server running?`
            : `Error: ${message}`,
        );
        process.exit(1);
      }
    });

  return widget;
}

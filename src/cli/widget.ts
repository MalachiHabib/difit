import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { Command } from 'commander';

import type { ReviewWidget } from '../types/diff.js';
import { parseWidgetFile } from '../utils/widgets.js';

/** Reads widgets from `.mmd`, `.mermaid`, `.c4`, `.likec4`, `.html` or JSON files. If a file is missing or invalid, throws an error naming it. */
export function loadWidgetFiles(paths: string[]): ReviewWidget[] {
  return paths.flatMap((path) => {
    try {
      // An absolute path, so a comment on the diagram names a file the agent can open.
      return parseWidgetFile(resolve(path), readFileSync(path, 'utf8'));
    } catch (error) {
      const reason =
        error instanceof Error && 'code' in error && error.code === 'ENOENT'
          ? 'file not found'
          : error instanceof Error
            ? error.message
            : 'unreadable';
      throw new Error(`${path}: ${reason}`);
    }
  });
}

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
      'Check widget files (.mmd, .mermaid, .c4, .likec4, .html or JSON) load and their Mermaid and LikeC4 diagrams parse',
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

  return widget;
}

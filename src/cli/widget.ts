import { resolve } from 'node:path';

import { Command } from 'commander';

import { loadWidgetFiles } from '../review/widgetFiles.js';
import type { ReviewWidget } from '../types/diff.js';

import {
  callReview,
  failCommand,
  jsonOption,
  type JsonOption,
  printResult,
  reviewOption,
} from './reviewClient.js';

type MermaidParser = (source: string) => Promise<unknown>;

let mermaidParserPromise: Promise<MermaidParser> | null = null;

async function loadMermaidParser(): Promise<MermaidParser> {
  const { Window } = await import('happy-dom');
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document });
  const { default: mermaid } = await import('mermaid');
  return (source) => mermaid.parse(source);
}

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
    .addOption(jsonOption())
    .action(async (files: string[], output: JsonOption) => {
      const problems = await checkWidgetFiles(files);
      if (problems.length > 0) {
        const text = problems.join('\n\n');
        if (output.json) failCommand(new Error(text), output);
        console.error(text);
        process.exit(1);
      }
      printResult(output, `OK: ${files.length} widget file(s) valid`, { files });
    });

  widget
    .command('attach')
    .description(
      'Attach widget files to a running review, like --widget-file at launch. Edits to an attached file show by themselves.',
    )
    .argument('<files...>', 'widget files to attach')
    .addOption(reviewOption())
    .action(async (files: string[], opts: { review: string }) => {
      try {
        const { attached = [] } = await callReview<{ attached?: string[] }>(
          opts.review,
          '/api/widget-files',
          'POST',
          { paths: files.map((file) => resolve(file)) },
        );
        console.log(JSON.stringify({ success: true, attached }));
      } catch (error) {
        failCommand(error);
      }
    });

  return widget;
}

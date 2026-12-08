import type { ReviewWidget } from '../types/diff.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeWidget(value: unknown): ReviewWidget {
  if (!isRecord(value)) {
    throw new Error('Invalid --widget value: expected an object');
  }
  if (!isNonEmptyString(value.type)) {
    throw new Error('Invalid --widget field: type');
  }
  if (!isNonEmptyString(value.source)) {
    throw new Error('Invalid --widget field: source');
  }
  if (value.title !== undefined && typeof value.title !== 'string') {
    throw new Error('Invalid --widget field: title');
  }

  const type = value.type.trim();
  const lifted = type === 'mermaid' ? liftFrontMatterTitle(value.source) : { source: value.source };
  const ownTitle =
    type === 'likec4'
      ? likeC4IndexTitle(value.source)
      : type === 'html'
        ? htmlTitle(value.source)
        : type === 'markdown'
          ? markdownTitle(value.source)
          : lifted.title;
  const title = isNonEmptyString(value.title) ? value.title.trim() : ownTitle;

  return { type, source: lifted.source, ...(title ? { title } : {}) };
}

/** Reads the title of a LikeC4 model's `index` view, the view the widget opens on. If it has none, returns undefined. */
function likeC4IndexTitle(source: string): string | undefined {
  return /\bview\s+index\s*\{\s*title\s+(['"])(.*?)\1/.exec(source)?.[2];
}

/** Reads the text of an HTML page's `<title>`. If it has none, returns undefined. */
function htmlTitle(source: string): string | undefined {
  return /<title[^>]*>([\s\S]*?)<\/title>/i.exec(source)?.[1]?.trim() || undefined;
}

/** Reads the text of a markdown page's first level one heading. If it has none, returns undefined. */
function markdownTitle(source: string): string | undefined {
  return /^#[ \t]+(.+?)[ \t#]*$/m.exec(source)?.[1]?.trim() || undefined;
}

/**
 * Moves a Mermaid front matter `title:` out of the diagram text, so the overview tab shows it once.
 * If there is no front matter title, returns the source unchanged.
 */
function liftFrontMatterTitle(source: string): {
  title?: string;
  source: string;
} {
  const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!frontMatter?.[1]) return { source };

  const lines = frontMatter[1].split(/\r?\n/);
  const titleIndex = lines.findIndex((line) => /^title:\s*\S/.test(line));
  const titleLine = lines[titleIndex];
  if (titleLine === undefined) return { source };

  const title = titleLine
    .replace(/^title:\s*/, '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
  lines.splice(titleIndex, 1);
  const rest = source.slice(frontMatter[0].length);
  const keptFrontMatter = lines.some((line) => line.trim())
    ? `---\n${lines.join('\n')}\n---\n`
    : '';
  return { title, source: keptFrontMatter + rest };
}

function parseWidgetJson(value: string): ReviewWidget[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('Invalid --widget JSON');
  }
  return Array.isArray(parsed) ? parsed.map(normalizeWidget) : [normalizeWidget(parsed)];
}

/** Parses `--widget` JSON values, each a widget object or an array of them. If any value is invalid, throws. */
export function parseWidgetOptions(values: string[]): ReviewWidget[] {
  return values.flatMap(parseWidgetJson);
}

const RAW_WIDGET_TYPES: [RegExp, string, string][] = [
  [/\.(mmd|mermaid)$/i, 'mermaid', 'Mermaid'],
  [/\.(c4|likec4)$/i, 'likec4', 'LikeC4'],
  [/\.html?$/i, 'html', 'HTML'],
  [/\.(md|markdown)$/i, 'markdown', 'Markdown'],
];

/** Parses a widget file's content: raw Mermaid for `.mmd` or `.mermaid`, raw LikeC4 for `.c4` or `.likec4`, a plan page for `.html` or `.htm`, a markdown page for `.md` or `.markdown`, otherwise widget JSON. If the content is invalid, throws. */
export function parseWidgetFile(path: string, content: string): ReviewWidget[] {
  const raw = RAW_WIDGET_TYPES.find(([pattern]) => pattern.test(path));
  if (raw) {
    const [, type, name] = raw;
    if (!content.trim()) {
      throw new Error(`${name} file is empty`);
    }
    return [
      {
        ...normalizeWidget({ type, source: content }),
        file: { path, content },
      },
    ];
  }
  return parseWidgetJson(content);
}

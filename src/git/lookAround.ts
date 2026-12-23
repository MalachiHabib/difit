import { execFile } from 'child_process';

/** A function, class or value near a spot. */
export type LookPlace = { file: string; line: number; name: string };

/** The code around a spot: what it sits in, what uses that, and what that uses. */
export type LookAround = {
  file: string;
  start: number;
  end: number;
  name?: string;
  usedBy: LookPlace[];
  uses: LookPlace[];
};

// Works on names and indentation, not a parser, so it does something useful in any language and
// never needs one set up. It can miss a use or name a wrong one; the code is a click away.

const MAX_PLACES = 8;
const MAX_HITS = 400;

const KEYWORDS =
  'function|def|fn|func|fun|class|interface|struct|enum|trait|type|record|object|module|const|let|var|val';
const VALUE_KEYWORDS = new Set(['const', 'let', 'var', 'val']);
const MODIFIERS =
  'public|private|protected|internal|static|final|abstract|async|override|default|suspend|open';
const NAMED = new RegExp(`\\b(${KEYWORDS})\\s+(?:\\([^)]*\\)\\s*)?([A-Za-z_$][\\w$]*)`);
const METHOD =
  /^\s*(?:[\w$<>[\],.?@]+\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\([^;]*(?:\)\s*(?::[^={]+|throws [\w, .]+)?\{|,|\()\s*$/;
const NOT_METHODS = /^\s*(?:if|else|for|while|switch|catch|return|await|new|throw|do|try|with)\b/;
const IMPORT =
  /^\s*(?:import\b|from\b|export\s*(?:\{|\*)|use\s|using\s|#include|package\s|\}\s*from\b)/;
const COMMENT = /^\s*(?:\/\/|\/?\*|#(?!\w+\s*\()|--|<!--)/;
const TEST_PATH = /(?:^|[/._-])(?:tests?|specs?|__tests__)(?:[/._-]|$)/i;

type Definition = { name: string; start: number; end: number; isValue: boolean; indent: number };

const indentOf = (line: string) => line.length - line.trimStart().length;

function definedOn(line: string): { name: string; isValue: boolean } | undefined {
  if (IMPORT.test(line) || COMMENT.test(line)) return undefined;
  const named = NAMED.exec(line);
  if (named?.[1] && named[2]) return { name: named[2], isValue: VALUE_KEYWORDS.has(named[1]) };
  if (NOT_METHODS.test(line)) return undefined;
  const method = METHOD.exec(line);
  // A bare `name(` with nothing before it is a call that runs over lines, unless it opens a body.
  if (!method?.[1] || (!/\{\s*$/.test(line) && !/^\s*[\w$<>[\],.?@]+\s+\S/.test(line)))
    return undefined;
  if (/=>\s*\{\s*$/.test(line)) return undefined;
  return { name: method[1], isValue: false };
}

/** The last line of the block that starts on `start`, going by indentation. Lines count from 1. */
function blockEnd(lines: string[], start: number): number {
  const indent = indentOf(lines[start - 1] ?? '');
  let end = start;
  for (let n = start + 1; n <= lines.length; n += 1) {
    const line = lines[n - 1] ?? '';
    if (!line.trim()) continue;
    if (indentOf(line) > indent) {
      end = n;
      continue;
    }
    if (indentOf(line) < indent || !/^\s*[)\]}]/.test(line)) break;
    end = n;
    // `}) {` closes the parameters and opens the body, so the block goes on.
    if (!/[{(:]\s*$/.test(line)) break;
  }
  return end;
}

/** Gets the function or class that holds a line. If nothing does, returns undefined. */
export function enclosing(lines: string[], line: number): Definition | undefined {
  let value: Definition | undefined;
  for (let n = Math.min(line, lines.length); n >= 1; n -= 1) {
    const text = lines[n - 1] ?? '';
    const found = definedOn(text);
    if (!found) continue;
    const end = blockEnd(lines, n);
    if (end < line) continue;
    const definition = { ...found, start: n, end, indent: indentOf(text) };
    // A local value inside a function is a detail of it; the function is what others use.
    if (!found.isValue || definition.indent === 0) return definition;
    value ??= definition;
  }
  return value;
}

const escape = (name: string) => name.replace(/\$/g, '\\$');

// Prose that happens to use a name isn't the code.
const NOT_CODE = /\.(?:md|mdx|txt|json|lock|ya?ml|html|css|svg)$/i;

type Hit = { file: string; line: number; text: string };

function grep(repoPath: string, ref: string | undefined, args: string[]): Promise<Hit[]> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['grep', '-nIz', ...(ref ? [] : ['--untracked']), ...args, ...(ref ? [ref] : [])],
      { cwd: repoPath, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      // git grep exits with 1 when it finds nothing.
      (_error, stdout) => {
        const hits = stdout.split('\n').flatMap((row): Hit[] => {
          const [path, line, ...text] = row.split('\0');
          if (!path || !line) return [];
          const file = ref && path.startsWith(`${ref}:`) ? path.slice(ref.length + 1) : path;
          return [{ file, line: Number(line), text: text.join('\0') }];
        });
        resolve(hits.slice(0, MAX_HITS));
      },
    );
  });
}

/** The text of a file's imports, lists over several lines included. */
const importsOf = (text: string) =>
  (text.match(/^\s*(?:import|from|use|using|#include)\b[^;'"]*(?:['"][^'"\n]*['"])?/gm) ?? []).join(
    '\n',
  );

const hasWord = (text: string, word: string) =>
  new RegExp(`(?<![\\w$])${escape(word)}(?![\\w$])`).test(text);

/** What other files call this one: its name, or its folder's when the name says nothing. */
function moduleName(file: string): string {
  const parts = file.split('/');
  const base = (parts.at(-1) ?? '').split('.')[0] ?? '';
  return /^(?:index|mod|main|lib|__init__)$/.test(base) ? (parts.at(-2) ?? base) : base;
}

const folderOf = (file: string) => file.split('/').slice(0, -1).join('/');

const byCode = (from: string) => (a: { file: string }, b: { file: string }) => {
  const rank = ({ file }: { file: string }) => (file === from ? 0 : TEST_PATH.test(file) ? 2 : 1);
  return rank(a) - rank(b);
};

type Options = {
  repoPath: string;
  /** The commit to look in, or undefined for the working tree. */
  ref: string | undefined;
  read: (file: string) => Promise<string>;
  file: string;
  line: number;
  /** What the line was in, to find it again after lines moved. */
  name?: string;
};

/** Finds the code around a line: what it sits in, what uses that, and what that uses. */
export async function lookAround(options: Options): Promise<LookAround> {
  const { repoPath, ref, file } = options;
  const texts = new Map<string, Promise<string[]>>();
  const linesOf = (path: string) => {
    const known = texts.get(path);
    if (known) return known;
    const loading = options.read(path).then(
      (text) => text.split('\n'),
      () => [],
    );
    texts.set(path, loading);
    return loading;
  };

  const lines = (await options.read(file)).split('\n');
  let line = Math.min(Math.max(1, options.line), lines.length);
  let spot = enclosing(lines, line);
  if (options.name && spot?.name !== options.name) {
    const moved = lines.findIndex((text) => definedOn(text)?.name === options.name);
    if (moved >= 0) {
      line = moved + 1;
      spot = enclosing(lines, line);
    }
  }
  const start = spot?.start ?? Math.max(1, line - 4);
  const end = spot?.end ?? Math.min(lines.length, line + 4);

  const findUses = async (): Promise<LookPlace[]> => {
    if (!spot) return [];
    const hits = (await grep(repoPath, ref, ['-wF', '-e', spot.name]))
      .filter((hit) => !(hit.file === file && hit.line >= start && hit.line <= end))
      .filter((hit) => !IMPORT.test(hit.text) && !COMMENT.test(hit.text))
      .filter((hit) => !NOT_CODE.test(hit.file))
      .sort(byCode(file));
    // A common name turns up all over, so files that mention this one come first.
    const related = new Set([file]);
    for (const other of new Set(hits.map((hit) => hit.file))) {
      const isNear = folderOf(other) === folderOf(file);
      if (isNear || hasWord((await linesOf(other)).join('\n'), moduleName(file))) {
        related.add(other);
      }
    }
    const likely = hits.filter((hit) => related.has(hit.file));
    const places = new Map<string, LookPlace>();
    for (const hit of likely.length > 0 ? likely : hits) {
      if (places.size >= MAX_PLACES) break;
      const around = enclosing(await linesOf(hit.file), hit.line);
      const name = around?.name ?? hit.file.split('/').at(-1) ?? hit.file;
      const key = `${hit.file}:${name}`;
      // In a list of imported names, the line is only the name.
      if (/^\s*[\w$]+,?\s*$/.test(hit.text) && !around) continue;
      if (!places.has(key)) places.set(key, { file: hit.file, line: hit.line, name });
    }
    return [...places.values()];
  };

  const findUsed = async (): Promise<LookPlace[]> => {
    const body = lines
      .slice(start - 1, end)
      .filter((text) => !COMMENT.test(text))
      .join('\n')
      .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, '""');
    const names = [...new Set(body.match(/[A-Za-z_$][\w$]*/g) ?? [])].filter(
      (name) => name.length > 2 && name !== spot?.name,
    );
    if (names.length === 0) return [];
    const any = `(${names.map(escape).join('|')})`;
    const hits = await grep(repoPath, ref, [
      '-E',
      '-e',
      `(^|[^[:alnum:]_])(${KEYWORDS})[[:space:]]+${any}([^[:alnum:]_$]|$)`,
      '-e',
      `^[[:space:]]*((${MODIFIERS})[[:space:]]+)+([][:alnum:]_<>,.?[ ]+[[:space:]]+)?${any}[[:space:]]*\\(`,
    ]);
    const imports = importsOf(lines.join('\n'));
    const isReachable = (hit: Hit, name: string) =>
      hit.file === file ||
      hasWord(imports, name) ||
      // A type in the same package, or a method called on something, has no import of its own.
      (!TEST_PATH.test(hit.file) &&
        (/^[A-Z]/.test(name) || new RegExp(`\\.${escape(name)}\\s*\\(`).test(body)));
    const places = new Map<string, LookPlace>();
    for (const hit of hits.sort(byCode(file))) {
      const found = definedOn(hit.text);
      if (!found || !names.includes(found.name) || places.has(found.name)) continue;
      // Another function's local value has nothing to do with this one.
      if (found.isValue && indentOf(hit.text) > 0) continue;
      if (hit.file === file && hit.line >= start && hit.line <= end) continue;
      if (!isReachable(hit, found.name) || NOT_CODE.test(hit.file)) continue;
      places.set(found.name, { file: hit.file, line: hit.line, name: found.name });
    }
    // In the order the code mentions them.
    return names.flatMap((name) => places.get(name) ?? []).slice(0, MAX_PLACES);
  };

  const [usedBy, uses] = await Promise.all([findUses(), findUsed()]);
  return { file, start, end, name: spot?.name, usedBy, uses };
}

/** Names the function or class a line sits in. If it's in none, or the file can't be read, returns undefined. */
export async function nameAt(
  code: { readFile: (path: string) => Promise<string> },
  file: string,
  line: number,
): Promise<string | undefined> {
  try {
    return enclosing((await code.readFile(file)).split('\n'), line)?.name;
  } catch {
    return undefined;
  }
}

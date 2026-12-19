import { type DiffFile } from '../../types/diff';
import { type MergedChunk } from '../hooks/useExpandedLines';

interface MergedChunksState {
  diffVersion: number | null;
  byFile: Map<string, MergedChunk[]>;
}

export const EMPTY_MERGED_CHUNKS_STATE: MergedChunksState = {
  diffVersion: null,
  byFile: new Map(),
};

export function buildMergedChunksState(
  diffVersion: number,
  renderedFilePaths: Set<string>,
  filesByPath: Map<string, DiffFile>,
  getMergedChunks: (file: DiffFile) => MergedChunk[],
): MergedChunksState {
  const next = new Map<string, MergedChunk[]>();

  renderedFilePaths.forEach((path) => {
    const file = filesByPath.get(path);
    if (!file) return;
    next.set(path, getMergedChunks(file));
  });

  return {
    diffVersion,
    byFile: next,
  };
}

export function getMergedChunksForVersion(
  state: MergedChunksState,
  diffVersion: number,
  filePath: string,
): MergedChunk[] | undefined {
  if (state.diffVersion !== diffVersion) {
    return undefined;
  }

  return state.byFile.get(filePath);
}

/**
 * What to expand so that `line` (new side) shows, with a few lines around it. Undefined when it
 * already does.
 */
export function expansionFor(
  chunks: MergedChunk[],
  line: number,
  context = 3,
): { chunkIndex: number; direction: 'up' | 'down'; count: number } | undefined {
  if (chunks.some((chunk) => chunk.lines.some((l) => l.newLineNumber === line))) return undefined;
  const next = chunks.find((chunk) => chunk.newStart > line);
  if (next) {
    const count = Math.min(next.hiddenLinesBefore, next.newStart - line + context);
    const chunkIndex = next.originalIndices[0];
    return count > 0 && chunkIndex !== undefined
      ? { chunkIndex, direction: 'up', count }
      : undefined;
  }
  const last = chunks.at(-1);
  const chunkIndex = last?.originalIndices.at(-1);
  if (!last || chunkIndex === undefined) return undefined;
  const count = line - (last.newStart + last.newLines - 1) + context;
  return count > 0 ? { chunkIndex, direction: 'down', count } : undefined;
}

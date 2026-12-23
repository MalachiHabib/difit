import type { DiffChunk, DiffLine } from '../../types/diff';

import {
  computeWordLevelDiff,
  shouldComputeWordDiff,
  type WordLevelDiffResult,
} from './wordLevelDiff';

export interface SideBySideLine {
  oldLine?: DiffLine;
  newLine?: DiffLine;
  oldLineNumber?: number;
  newLineNumber?: number;
  oldLineOriginalIndex?: number;
  newLineOriginalIndex?: number;
  wordLevelDiff?: WordLevelDiffResult;
}

export function toSideBySideLines({ lines, oldStart, newStart }: DiffChunk): SideBySideLine[] {
  const result: SideBySideLine[] = [];
  let oldLineNum = oldStart;
  let newLineNum = newStart;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line) {
      i++;
      continue;
    }

    if (line.type === 'normal') {
      result.push({
        oldLine: line,
        newLine: { ...line },
        oldLineNumber: line.oldLineNumber ?? oldLineNum,
        newLineNumber: line.newLineNumber ?? newLineNum,
        oldLineOriginalIndex: i,
        newLineOriginalIndex: i,
      });
      oldLineNum++;
      newLineNum++;
      i++;
    } else if (line.type === 'delete') {
      let j = i + 1;
      while (j < lines.length && lines[j]?.type === 'delete') {
        j++;
      }

      const deleteLines = lines.slice(i, j);
      const deleteStartIndex = i;
      const addLines: DiffLine[] = [];
      const addStartIndex = j;

      while (j < lines.length && lines[j]?.type === 'add') {
        const addLine = lines[j];
        if (addLine) {
          addLines.push(addLine);
        }
        j++;
      }

      const maxLines = Math.max(deleteLines.length, addLines.length);
      for (let k = 0; k < maxLines; k++) {
        const deleteLine = deleteLines[k];
        const addLine = addLines[k];

        let wordLevelDiff: WordLevelDiffResult | undefined;
        if (deleteLine && addLine) {
          if (shouldComputeWordDiff(deleteLine.content, addLine.content)) {
            wordLevelDiff = computeWordLevelDiff(deleteLine.content, addLine.content);
          }
        }

        result.push({
          oldLine: deleteLine,
          newLine: addLine,
          oldLineNumber: deleteLine ? (deleteLine.oldLineNumber ?? oldLineNum + k) : undefined,
          newLineNumber: addLine ? (addLine.newLineNumber ?? newLineNum + k) : undefined,
          oldLineOriginalIndex: deleteLine ? deleteStartIndex + k : undefined,
          newLineOriginalIndex: addLine ? addStartIndex + k : undefined,
          wordLevelDiff,
        });
      }

      oldLineNum += deleteLines.length;
      newLineNum += addLines.length;
      i = j;
    } else if (line.type === 'add') {
      result.push({
        newLine: line,
        newLineNumber: line.newLineNumber ?? newLineNum,
        newLineOriginalIndex: i,
      });
      newLineNum++;
      i++;
    }
  }

  return result;
}

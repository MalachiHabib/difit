import { ScanSearch } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';

import type { DiffChunk } from '../../../types/diff';
import type { LookSpot } from '../../../review/model';
import { LookContext } from '../../contexts/LookContext';

import { useViewport } from '../../hooks/useViewport';
import { CodeLines } from '../CodeLines';

import { AskCode } from '../rounds/AskCode';
import type { AppearanceSettings } from '../../utils/appearanceSettings';
import { useReviewUrl } from '../../contexts/ReviewUrlContext';
import { blobPath } from '../../utils/blobPath';

/** Makes unchanged code into a chunk the code view draws, counting lines from `start`. */
export function codeChunk(lines: string[], start: number): DiffChunk {
  return {
    header: `L${start}`,
    oldStart: start,
    oldLines: lines.length,
    newStart: start,
    newLines: lines.length,
    lines: lines.map((content, index) => ({
      type: 'normal',
      content,
      oldLineNumber: start + index,
      newLineNumber: start + index,
    })),
  };
}

/** Code a message points at, read from the files as they are now. Its name looks closer at it. */
export function CodeSnippet({
  file,
  start,
  end,
  syntaxTheme,
}: LookSpot & { syntaxTheme?: AppearanceSettings['syntaxTheme'] }) {
  const openLook = useContext(LookContext);
  const reviewUrl = useReviewUrl();
  const [lines, setLines] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetch(reviewUrl(blobPath(file, 'working')))
      .then((response) => (response.ok ? response.text() : ''))
      .catch(() => '')
      .then((text) => {
        if (!cancelled) setLines(text ? text.split('\n').slice(start - 1, end) : []);
      });
    return () => {
      cancelled = true;
    };
  }, [file, start, end, reviewUrl]);
  const { isMobile } = useViewport();
  const chunk = lines && lines.length > 0 && codeChunk(lines, start);
  const place = `${file}:${start}${end > start ? `-${end}` : ''}`;
  return (
    <figure className="my-2">
      <figcaption className="mb-1 font-mono text-[11px] text-github-text-muted">
        {openLook && chunk ? (
          <button
            type="button"
            title="Look closer at this code"
            onClick={() => openLook({ file, start, end })}
            className="flex max-w-full items-center gap-1 text-left hover:text-[#a371f7]"
          >
            <ScanSearch size={12} className="shrink-0" />
            <span className="break-all">{place}</span>
          </button>
        ) : (
          place
        )}
      </figcaption>
      {chunk &&
        (isMobile ? (
          <CodeLines lines={chunk.lines} file={file} syntaxTheme={syntaxTheme} />
        ) : (
          <AskCode chunks={[chunk]} file={file} syntaxTheme={syntaxTheme} />
        ))}
    </figure>
  );
}

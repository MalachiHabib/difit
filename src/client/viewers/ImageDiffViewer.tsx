import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { DEFAULT_DIFF_VIEW_MODE } from '../diff/diffMode';

import type { DiffViewerBodyProps } from './types';
import { fileService } from '../api/fileService';
import { useReviewAddress } from '../page/ReviewAddressContext';

type ImageInfo = { width: number; height: number; size: number };

const formatFileSize = (bytes: number): string => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const describeImage = ({ width, height, size }: ImageInfo): string =>
  [width && height ? `W: ${width}px | H: ${height}px` : '', formatFileSize(size)]
    .filter(Boolean)
    .join(' | ');

// Shows through transparent images
const checkerboardStyle = {
  backgroundImage: `
      linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%),
      linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%)
    `,
  backgroundSize: '20px 20px',
  backgroundPosition: '0 0, 10px 10px',
  backgroundColor: 'white',
};

/** One version of an image in a frame, with its dimensions and file size once it loads. */
function ImagePanel({
  src,
  alt,
  caption,
  fillsColumn = false,
}: {
  src: string;
  alt: string;
  caption: string;
  /** Makes the frame as wide as its column rather than its image. */
  fillsColumn?: boolean;
}) {
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const { data: size } = useQuery({
    queryKey: ['image-size', src],
    queryFn: async () => (await fileService.blob(src)).size,
    enabled: dimensions !== null,
    staleTime: 0,
    gcTime: 0,
  });
  const info: ImageInfo | null = dimensions && size !== undefined ? { ...dimensions, size } : null;

  return (
    <div className="text-center">
      <div
        className={`${fillsColumn ? '' : 'inline-block '}border border-github-border rounded-md p-4 bg-github-bg-secondary`}
      >
        <div className="text-github-text-muted mb-2" style={{ fontSize: '14px' }}>
          {caption}
        </div>
        <img
          src={src}
          alt={alt}
          className="max-w-full max-h-96 border border-github-border rounded mx-auto"
          style={{ ...checkerboardStyle, ...(hasFailed && { display: 'none' }) }}
          onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) =>
            setDimensions({ width, height })
          }
          onError={() => setHasFailed(true)}
        />
        {hasFailed && (
          <div className="text-github-text-muted text-sm mt-2">Image could not be loaded</div>
        )}
        {info && (info.width > 0 || info.size > 0) && (
          <div className="text-github-text-muted mt-2" style={{ fontSize: '14px' }}>
            {describeImage(info)}
          </div>
        )}
      </div>
    </div>
  );
}

export function ImageDiffViewer({
  file,
  diffMode,
  baseCommitish,
  targetCommitish,
}: DiffViewerBodyProps) {
  const review = useReviewAddress();
  const isSplit = (diffMode ?? DEFAULT_DIFF_VIEW_MODE) === 'split';
  const oldPath = file.oldPath || file.path;
  const oldSrc = fileService.url(review, oldPath, baseCommitish || 'HEAD~1');
  const newSrc = fileService.url(review, file.path, targetCommitish || 'HEAD');

  if (file.status === 'deleted') {
    return (
      <div className="bg-github-bg-primary p-4">
        <div className="mb-2 text-center">
          <span className="text-github-danger font-medium">Deleted Image</span>
        </div>
        <ImagePanel
          key={oldSrc}
          src={oldSrc}
          alt={`Previous version of ${oldPath}`}
          caption="Previous version:"
        />
      </div>
    );
  }

  if (file.status === 'added') {
    return (
      <div className="bg-github-bg-primary p-4">
        <div className="mb-2 text-center">
          <span className="text-diff-addition-text font-medium">Added Image</span>
        </div>
        <ImagePanel key={newSrc} src={newSrc} alt={`New image ${file.path}`} caption="New file:" />
      </div>
    );
  }

  return (
    <div className="bg-github-bg-primary p-4">
      <div className="text-center mb-4">
        <span className="text-github-text-primary font-medium">Modified Image</span>
      </div>
      <div className={isSplit ? 'grid grid-cols-2 gap-4' : 'space-y-6'}>
        <ImagePanel
          key={`old:${oldSrc}`}
          src={oldSrc}
          alt={`Previous version of ${oldPath}`}
          caption="Previous version:"
          fillsColumn={isSplit}
        />
        <ImagePanel
          key={`new:${newSrc}`}
          src={newSrc}
          alt={`Current version of ${file.path}`}
          caption="Current version:"
          fillsColumn={isSplit}
        />
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import type { DiffFile } from '../../types/diff';
import { FrontmatterTable } from '../markdown/FrontmatterTable';
import {
  MarkdownCodeBlock,
  readCodeBlock,
  sharedMarkdownElements,
} from '../markdown/markdownElements';
import { MermaidDiagram } from '../widgets/MermaidDiagram';
import { useMarkdownSources } from '../markdown/useMarkdownSources';
import { extractFrontmatter, getFrontmatterLines } from '../markdown/frontmatter';
import { computeFrontmatterDiff } from '../markdown/frontmatterDiff';
import {
  buildPreviewBlocks,
  buildRenderBlocks,
  isPlainPreviewBlock,
  stripFrontmatterBlocks,
  type PreviewBlock,
  type PreviewBlockType,
} from '../markdown/markdownPreviewBlocks';
import { isSafeUrl } from '../markdown/markdownUtils';

import { PreviewModeTabs, type PreviewMode } from './PreviewModeTabs';
import { TextDiffViewer } from './TextDiffViewer';
import type { DiffViewerBodyProps } from './types';

const headingStyles = [
  'text-[26px] font-semibold',
  'text-[22px] font-semibold',
  'text-xl font-semibold',
  'text-lg font-semibold',
  'text-base font-semibold uppercase tracking-wide',
  'text-base font-semibold',
];

const getMarkdownComponents = (syntaxTheme?: DiffViewerBodyProps['syntaxTheme']) => ({
  h1: ({ children }: { children?: React.ReactNode }) => (
    <h1 className={`${headingStyles[0]} mt-6 mb-2 first:mt-0`}>{children}</h1>
  ),
  h2: ({ children }: { children?: React.ReactNode }) => (
    <h2 className={`${headingStyles[1]} mt-6 mb-2 first:mt-0`}>{children}</h2>
  ),
  h3: ({ children }: { children?: React.ReactNode }) => (
    <h3 className={`${headingStyles[2]} mt-6 mb-2 first:mt-0`}>{children}</h3>
  ),
  h4: ({ children }: { children?: React.ReactNode }) => (
    <h4 className={`${headingStyles[3]} mt-6 mb-2 first:mt-0`}>{children}</h4>
  ),
  h5: ({ children }: { children?: React.ReactNode }) => (
    <h5 className={`${headingStyles[4]} mt-6 mb-2 first:mt-0`}>{children}</h5>
  ),
  h6: ({ children }: { children?: React.ReactNode }) => (
    <h6 className={`${headingStyles[5]} mt-6 mb-2 first:mt-0`}>{children}</h6>
  ),
  p: ({ children }: { children?: React.ReactNode }) => (
    <p className="text-base leading-7">{children}</p>
  ),
  ul: ({ children }: { children?: React.ReactNode }) => (
    <ul className="list-disc pl-6 text-base space-y-1">{children}</ul>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <ol className="list-decimal pl-6 text-base space-y-1">{children}</ol>
  ),
  li: ({ children }: { children?: React.ReactNode }) => <li>{children}</li>,
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <blockquote className="border-l-4 border-github-border pl-4 text-github-text-muted italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-github-border" />,
  ...sharedMarkdownElements,
  pre: ({ children }: { children?: React.ReactNode }) => {
    const { language, code } = readCodeBlock(children);
    if (language === 'mermaid' && code.trim()) return <MermaidDiagram chart={code} />;
    return (
      <MarkdownCodeBlock
        className="markdown-preview-code border border-github-border bg-github-bg-secondary p-3 overflow-x-auto text-sm"
        syntaxTheme={syntaxTheme}
      >
        {children}
      </MarkdownCodeBlock>
    );
  },
  code: ({ className, children }: { className?: string; children?: React.ReactNode }) => {
    if (className) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="px-1 py-0.5 rounded bg-github-bg-tertiary border border-github-border text-sm font-mono">
        {children}
      </code>
    );
  },
  table: ({ children }: { children?: React.ReactNode }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }: { children?: React.ReactNode }) => (
    <th className="px-3 py-2 text-left font-semibold border border-github-border">{children}</th>
  ),
  td: ({ children }: { children?: React.ReactNode }) => (
    <td className="px-3 py-2 border border-github-border">{children}</td>
  ),
});

const getBlockStyle = (type: PreviewBlockType) => {
  switch (type) {
    case 'add':
      return 'border-l-4 border-diff-addition-border';
    case 'delete':
      return 'border-l-4 border-diff-deletion-border';
    case 'change':
      return 'border-l-4 border-diff-addition-border';
    default:
      return 'border-l-4 border-transparent';
  }
};

const getCodeLineClass = (type: PreviewBlockType) => {
  switch (type) {
    case 'add':
    case 'change':
      return 'border-l-4 border-diff-addition-border bg-diff-addition-bg';
    case 'delete':
      return 'border-l-4 border-diff-deletion-border bg-diff-deletion-bg';
    default:
      return 'border-l-4 border-transparent';
  }
};

const MarkdownDiffPreview = ({
  blocks,
  syntaxTheme,
  baseContent,
  targetContent,
  fileStatus,
  diffStartsAtFileTop,
}: {
  blocks: PreviewBlock[];
  syntaxTheme?: DiffViewerBodyProps['syntaxTheme'];
  baseContent: string | null;
  targetContent: string | null;
  fileStatus: DiffFile['status'];
  diffStartsAtFileTop: boolean;
}) => {
  const components = useMemo(() => getMarkdownComponents(syntaxTheme), [syntaxTheme]);

  const frontmatterView = useMemo(() => {
    const baseAvailable = baseContent !== null;
    const targetAvailable = targetContent !== null;
    const baseData = baseAvailable ? extractFrontmatter(baseContent).data : null;
    const targetData = targetAvailable ? extractFrontmatter(targetContent).data : null;

    // When both sides needed for the diff are available we render a structured
    // table and strip the raw frontmatter lines from the preview blocks below.
    const canDiff =
      fileStatus === 'added'
        ? targetAvailable
        : fileStatus === 'deleted'
          ? baseAvailable
          : baseAvailable && targetAvailable;

    if (canDiff) {
      // Stripping only applies when the diff actually reaches the top of the
      // file; otherwise leading body lines that merely look like frontmatter
      // (e.g. a `---` horizontal rule) would be stripped by mistake.
      const stripBaseLines =
        !diffStartsAtFileTop || fileStatus === 'added'
          ? []
          : getFrontmatterLines(baseContent ?? '');
      const stripTargetLines =
        !diffStartsAtFileTop || fileStatus === 'deleted'
          ? []
          : getFrontmatterLines(targetContent ?? '');
      const baseInput = fileStatus === 'added' ? null : baseData;
      const targetInput = fileStatus === 'deleted' ? null : targetData;
      const entries = computeFrontmatterDiff(baseInput, targetInput);
      const hasFrontmatterChanges = entries.some((entry) => entry.status !== 'unchanged');
      const view = hasFrontmatterChanges ? (
        <FrontmatterTable mode="diff" entries={entries} label="Frontmatter" />
      ) : null;
      return { view, stripBaseLines, stripTargetLines };
    }

    // partial fetch failure or stdin — snapshot fallback with explanatory label.
    // The raw frontmatter lines are retained in the preview blocks.
    if (targetAvailable && targetData !== null) {
      return {
        view: (
          <FrontmatterTable
            mode="snapshot"
            data={targetData}
            label="Frontmatter (target only — base unavailable)"
          />
        ),
        stripBaseLines: [] as string[],
        stripTargetLines: [] as string[],
      };
    }
    if (baseAvailable && baseData !== null) {
      return {
        view: (
          <FrontmatterTable
            mode="snapshot"
            data={baseData}
            label="Frontmatter (base only — target unavailable)"
          />
        ),
        stripBaseLines: [] as string[],
        stripTargetLines: [] as string[],
      };
    }

    return { view: null, stripBaseLines: [] as string[], stripTargetLines: [] as string[] };
  }, [baseContent, targetContent, fileStatus, diffStartsAtFileTop]);

  const renderBlocks = useMemo(
    () =>
      buildRenderBlocks(
        stripFrontmatterBlocks(
          blocks,
          frontmatterView.stripBaseLines,
          frontmatterView.stripTargetLines,
        ),
      ),
    [blocks, frontmatterView.stripBaseLines, frontmatterView.stripTargetLines],
  );

  return (
    <div className="space-y-4">
      {frontmatterView.view}
      {renderBlocks.map((block, index) => {
        if (block.kind === 'fenced-code') {
          return (
            <div key={`preview-block-${index}`} className="px-4">
              <div className="markdown-preview-code overflow-x-auto rounded border border-github-border bg-github-bg-secondary text-sm font-mono text-github-text-primary">
                {block.lines.map((line, lineIndex) => (
                  <div
                    key={`preview-code-line-${index}-${lineIndex}`}
                    className={`${getCodeLineClass(line.type)} whitespace-pre px-3 py-1`}
                  >
                    {line.content || ' '}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        const rawContent = block.lines.join('\n');
        const trimmedContent = rawContent.trim();
        if (!trimmedContent) return null;
        const renderAsPlain = isPlainPreviewBlock(block.lines);
        return (
          <div key={`preview-block-${index}`} className={`px-4 ${getBlockStyle(block.type)}`}>
            {renderAsPlain ? (
              <pre className="whitespace-pre-wrap text-sm text-github-text-primary font-mono">
                {trimmedContent}
              </pre>
            ) : (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                urlTransform={(url) => (isSafeUrl(url) ? url : '')}
                components={components}
              >
                {trimmedContent}
              </ReactMarkdown>
            )}
          </div>
        );
      })}
    </div>
  );
};

const MarkdownFullPreview = ({
  content,
  syntaxTheme,
}: {
  content: string;
  syntaxTheme?: DiffViewerBodyProps['syntaxTheme'];
}) => {
  const components = useMemo(() => getMarkdownComponents(syntaxTheme), [syntaxTheme]);
  const { data: frontmatter, content: body } = useMemo(
    () => extractFrontmatter(content),
    [content],
  );

  return (
    <div className="space-y-4">
      <FrontmatterTable mode="snapshot" data={frontmatter} />
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => (isSafeUrl(url) ? url : '')}
        components={components}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
};

export function MarkdownDiffViewer(props: DiffViewerBodyProps) {
  const { file, baseCommitish, targetCommitish, mergedChunks, syntaxTheme } = props;
  const [mode, setMode] = useState<PreviewMode>('diff');
  const {
    contents,
    isPreviewLoading,
    previewError,
    partialFailureLabel,
    fullPreviewContent,
    hasFullPreview,
  } = useMarkdownSources(file, baseCommitish, targetCommitish);
  const previewBlocks = useMemo(() => buildPreviewBlocks(mergedChunks), [mergedChunks]);
  // Frontmatter can only appear in the diff when the first chunk starts at the
  // top of the file; a chunk starting mid-file must be body content even if its
  // leading lines happen to match the frontmatter (e.g. a `---` horizontal rule).
  const diffStartsAtFileTop = useMemo(() => {
    const firstChunk = mergedChunks[0];
    return firstChunk !== undefined && (firstChunk.oldStart <= 1 || firstChunk.newStart <= 1);
  }, [mergedChunks]);

  useEffect(() => {
    if (mode === 'full-preview' && !hasFullPreview) {
      setMode('diff-preview');
    }
  }, [hasFullPreview, mode]);

  return (
    <div className="bg-github-bg-primary">
      <div className="flex items-center justify-between border-b border-github-border px-4 py-2">
        <PreviewModeTabs mode={mode} hasFullPreview={hasFullPreview} onModeChange={setMode} />
      </div>

      {mode === 'diff' && <TextDiffViewer {...props} />}

      {mode === 'diff-preview' && (
        <div className="p-4">
          {partialFailureLabel && (
            <div className="text-sm text-github-text-muted mb-3">{partialFailureLabel}</div>
          )}
          <MarkdownDiffPreview
            blocks={previewBlocks}
            syntaxTheme={syntaxTheme}
            baseContent={contents.base}
            targetContent={contents.target}
            fileStatus={file.status}
            diffStartsAtFileTop={diffStartsAtFileTop}
          />
        </div>
      )}

      {mode === 'full-preview' && (
        <div className="p-4">
          {isPreviewLoading && (
            <div className="text-sm text-github-text-muted mb-3">Loading preview...</div>
          )}
          {previewError && <div className="text-sm text-github-danger mb-3">{previewError}</div>}
          {partialFailureLabel && (
            <div className="text-sm text-github-text-muted mb-3">{partialFailureLabel}</div>
          )}
          {!isPreviewLoading && !previewError && fullPreviewContent !== null && (
            <MarkdownFullPreview content={fullPreviewContent} syntaxTheme={syntaxTheme} />
          )}
          {!isPreviewLoading && !previewError && fullPreviewContent === null && (
            <div className="text-sm text-github-text-muted">Preview unavailable.</div>
          )}
        </div>
      )}
    </div>
  );
}

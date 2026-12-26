import { WHOLE_REVIEW } from '../review/comments';
import type { CommentThread } from './types';
import { Settings, FileText } from 'lucide-react';
import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';

import { type DiffSelection, type DiffSide, type LineNumber, type FileChange } from '../types/diff';
import { createDiffSelection, getDiffSelectionKey } from '../utils/diffSelection';

import { ChangedLines } from './rounds/ChangedLines';
import { ArrivalCard, RoundSteps, useArrival, useRoundStep } from './rounds/RoundSteps';
import { CommentThreadCard, ThreadFooterContext } from './comments/CommentThreadCard';
import { RoundAsks } from './rounds/RoundAsks';
import { ThreadChangesFooter, viewIdsOf } from './rounds/RoundParts';
import { DiagramViewsContext } from './comments/CommentBodyRenderer';
import { LookPane } from './looks/LookPane';
import { TalkBar } from './looks/TalkBar';
import { LookContext } from './looks/LookContext';
import { MobileReview } from './mobile/MobileReview';
import { useAlsoChanged, useLatestChanges, useThreadHistories } from './rounds/useRounds';
import { DesktopWholeChange, type WholeChangeProps } from './diff/DesktopWholeChange';
import { CodeViewTabs } from './diff/CodeViewTabs';
import { MainTabs } from './shared/MainTabs';
import { ReviewSidebar } from './shared/ReviewSidebar';
import { DiffViewer } from './diff/DiffViewer';
import { HelpModal } from './shared/HelpModal';
import { NoiseFilterButton } from './diff/NoiseFilterButton';
import { ReviewBanner } from './shared/ReviewBanner';
import { SendBar } from './rounds/SendBar';
import { SaveFailed } from './shared/SaveFailed';
import { SettingsModal } from './settings/SettingsModal';
import { WordHighlightProvider } from './syntax/WordHighlightContext';
import { usePageState } from './page/usePageState';
import { useSharedAppearance } from './settings/useSharedAppearance';
import { useNoiseFilter } from './diff/useNoiseFilter';
import { useCollapsedFiles } from './diff/useCollapsedFiles';
import { useDiffData } from './diff/useDiffData';
import { useFileChunks, useRevealedThreads } from './diff/useFileChunks';
import { useLayoutSettings } from './settings/useLayoutSettings';
import { useLookPane } from './looks/useLookPane';
import { useReviewThreads } from './comments/useReviewThreads';
import { useReview } from './useReview';
import { useKeyboardNavigation } from './keyboard/useKeyboardNavigation';
import { useTabKeys } from './keyboard/useTabKeys';
import { useLazyDiffRendering } from './diff/useLazyDiffRendering';
import { useViewedFiles } from './diff/useViewedFiles';
import { useViewport } from './shared/useViewport';
import { findCommentPosition } from './comments/commentPosition';
import { closeEmptyCommentForms, flashThread } from './comments/commentDom';
import { isPipedDiff, wholeFileUnavailableReason } from './diff/fileView';
import { isPlanWidget, PlanModal, planThreadPath, type PlanFocus } from './widgets/PlanModal';
import { ReviewOverview, type WidgetComments } from './widgets/ReviewOverview';
import { NOISE_REQUEST_PREFIX } from '../utils/reviewProtocol';

const CodeLens = lazy(() => import('./widgets/CodeLens'));

const EMPTY_COMMENT_THREADS: CommentThread[] = [];
const NO_CHANGES: FileChange[] = [];
const NO_DIAGRAMS: ReadonlySet<string> = new Set();

type MainView = 'overview' | 'files';

function App() {
  const { state, refresh } = usePageState();
  const { code: codeVersion, talk, agent: submissions } = state?.review ?? {};
  const {
    rawDiffData,
    setDiffData,
    diffDataVersion,
    fetchDiffData,
    ignoreWhitespace,
    setIgnoreWhitespace,
    loading,
    error,
  } = useDiffData(codeVersion);
  const { diffMode, changeDiffMode, sidebarWidth, isResizingSidebar, startSidebarResize } =
    useLayoutSettings();
  const review = useReview(talk);
  const noise = useNoiseFilter(rawDiffData, review.hidden, talk);
  const diffData = noise.diff;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [planFocus, setPlanFocus] = useState<PlanFocus | null>(null);
  const [mainView, setMainView] = useState<MainView>('files');
  const hasDiagrams = diffData?.widgets?.some((widget) => !isPlanWidget(widget)) ?? false;
  const activeView = hasDiagrams ? mainView : 'files';
  const [askFocus, setAskFocus] = useState<string | null>(null);
  const clearAskFocus = useCallback(() => setAskFocus(null), []);
  const diffScrollContainerRef = useRef<HTMLElement | null>(null);

  const resolvedSelection = useMemo<DiffSelection | null>(() => {
    if (!diffData?.baseCommitish || !diffData?.targetCommitish) {
      return null;
    }

    return createDiffSelection(
      diffData.baseCommitish,
      diffData.targetCommitish,
      diffData.requestedBaseMode,
    );
  }, [diffData]);
  const resolvedSelectionKey = useMemo(() => {
    if (!resolvedSelection) {
      return null;
    }

    return getDiffSelectionKey(resolvedSelection);
  }, [resolvedSelection]);

  const { settings, updateSettings } = useSharedAppearance();
  const { isMobile } = useViewport();

  const commentsContextKey = useMemo(() => {
    if (!resolvedSelectionKey) {
      return null;
    }

    return `${diffData?.repositoryId ?? 'default'}:${resolvedSelectionKey}`;
  }, [diffData?.repositoryId, resolvedSelectionKey]);
  const { comments, rounds, addThread, replyToThread, updateMessage, removeThread, removeMessage } =
    review;
  const [hasFailedToSave, setHasFailedToSave] = useState(false);
  const report = useCallback((action: Promise<unknown>) => {
    setHasFailedToSave(false);
    action.catch((saveError: unknown) => {
      console.error('Failed to save:', saveError);
      setHasFailedToSave(true);
    });
  }, []);
  const handleRemoveThread = useCallback(
    (threadId: string) => report(removeThread(threadId)),
    [removeThread, report],
  );
  const handleRemoveMessage = useCallback(
    (threadId: string, messageId: string) => report(removeMessage(threadId, messageId)),
    [removeMessage, report],
  );
  const latestChanges = useLatestChanges(rounds, diffDataVersion);
  const {
    lookAt,
    isLookingAround,
    lookAround,
    opened,
    showLook,
    openLooks,
    openLook,
    lookPaneProps,
  } = useLookPane({ review, report });
  const threadHistories = useThreadHistories(diffDataVersion, rounds.length, comments.length);
  const [viewRound, setViewRound] = useRoundStep(rounds);
  const arrival = useArrival(rounds, viewRound);
  const alsoChanged = useAlsoChanged(viewRound, diffDataVersion);
  const roundFooter = useCallback(
    (thread: CommentThread) =>
      thread.isUnsent && thread.messages.length === 1 ? null : (
        <ThreadChangesFooter history={threadHistories[thread.id]} only={viewRound ?? undefined} />
      ),
    [threadHistories, viewRound],
  );

  const {
    viewedFiles,
    changedSinceViewedFiles,
    hasLoadedInitialViewedFiles,
    toggleFileViewed,
    setFilesViewed,
    clearViewedFiles,
  } = useViewedFiles(
    resolvedSelection?.baseCommitish,
    resolvedSelection?.targetCommitish,
    diffData?.commit,
    diffData?.files,
    diffData?.repositoryId,
    settings.autoViewedPatterns,
    resolvedSelection?.baseMode,
  );

  const hasCleanedRef = useRef(false);
  const shouldClear = diffData?.clearComments;
  useEffect(() => {
    if (!shouldClear || hasCleanedRef.current) return;
    hasCleanedRef.current = true;
    clearViewedFiles();
  }, [shouldClear, clearViewedFiles]);

  const {
    renderedFilePaths,
    ensureFileRendered,
    ensureFilesRenderedUpTo,
    registerLazyFileContainer,
    scrollFileIntoDiffContainer,
    isFileScrolledPastContainerTop,
  } = useLazyDiffRendering({
    diffData,
    diffScrollContainerRef,
    setDiffData,
  });

  const {
    collapsedFiles,
    toggleFileReviewed,
    toggleFolderReviewed,
    toggleFileCollapsed,
    toggleAllFilesCollapsed,
  } = useCollapsedFiles({
    diffData,
    resolvedSelectionKey,
    viewedFiles,
    hasLoadedInitialViewedFiles,
    toggleFileViewed,
    setFilesViewed,
    isFileScrolledPastContainerTop,
    scrollFileIntoDiffContainer,
  });

  const {
    filesByPath,
    navigableFiles,
    chunksOf,
    codeView,
    wholeFiles,
    toggleWholeFile,
    isExpandLoading,
    expandLines,
    expandAllBetweenChunks,
    prefetchFileContent,
  } = useFileChunks({ diffData, diffDataVersion, renderedFilePaths, collapsedFiles });

  const widgetFilePaths = useMemo(
    () => new Set((diffData?.widgets ?? []).flatMap((widget) => widget.file?.path ?? [])),
    [diffData],
  );

  const {
    normalizedThreads,
    showAuthorBadges,
    split,
    wholeChangeNotes,
    threadsByFile,
    addressed,
    cardThreads,
    cardsByFile,
  } = useReviewThreads({
    comments,
    threadHistories,
    rounds,
    navigableFiles,
    filesByPath,
    widgetFilePaths,
  });
  useRevealedThreads({ threadsByFile, filesByPath, chunksOf, diffDataVersion, expandLines });

  const [commentTrigger, setCommentTrigger] = useState<{
    fileIndex: number;
    chunkIndex: number;
    lineIndex: number;
  } | null>(null);
  const hoveredFileIndexRef = useRef<number | null>(null);
  const getHoveredFileIndex = useCallback(() => hoveredFileIndexRef.current, []);

  const areMainTabsShown = viewRound === null && !isLookingAround;
  useTabKeys<MainView>({
    tabs: hasDiagrams ? ['files', 'overview'] : ['files'],
    current: activeView,
    onChange: setMainView,
    enabled: areMainTabsShown,
  });

  const { cursor, isHelpOpen, setIsHelpOpen, setCursorPosition, rememberFilePosition } =
    useKeyboardNavigation({
      files: navigableFiles,
      comments: cardThreads,
      viewMode: diffMode,
      reviewedFiles: viewedFiles,
      onToggleReviewed: toggleFileReviewed,
      onToggleWholeFile: toggleWholeFile,
      getHoveredFileIndex,
      enabled: !isLookingAround,
      isShowingFiles: viewRound === null && activeView === 'files',
      onLook: (file, line) => openLook({ file, start: line, end: line }),
      bracketsStepFiles: rounds.length === 0,
      onCreateComment: () => {
        if (cursor) {
          setCommentTrigger({
            fileIndex: cursor.fileIndex,
            chunkIndex: cursor.chunkIndex,
            lineIndex: cursor.lineIndex,
          });
        }
      },
      onRefresh: () => void fetchDiffData(),
    });

  const handleViewedButtonToggle = useCallback(
    (filePath: string) => {
      void toggleFileReviewed(filePath);
      if (diffData) {
        const fileIndex = diffData.files.findIndex((f) => f.path === filePath);
        if (fileIndex !== -1) {
          rememberFilePosition(fileIndex);
        }
      }
    },
    [toggleFileReviewed, diffData, rememberFilePosition],
  );

  const isCursorAwaitingRender = useRef(false);
  useEffect(() => {
    if (!diffData || !cursor) return;

    const filePath = diffData.files[cursor.fileIndex]?.path;
    if (!filePath) return;

    if (!renderedFilePaths.has(filePath)) {
      isCursorAwaitingRender.current = true;
      ensureFilesRenderedUpTo(filePath);
    } else if (isCursorAwaitingRender.current && chunksOf(filePath).length > 0) {
      isCursorAwaitingRender.current = false;
      setCursorPosition(cursor);
    }
  }, [cursor, diffData, chunksOf, ensureFilesRenderedUpTo, renderedFilePaths, setCursorPosition]);

  const handleLineClick = useCallback(
    (fileIndex: number, chunkIndex: number, lineIndex: number, side: 'left' | 'right') => {
      setCursorPosition({
        fileIndex,
        chunkIndex,
        lineIndex,
        side,
      });
    },
    [setCursorPosition],
  );

  const handleCommentTriggerHandled = useCallback(() => {
    setCommentTrigger(null);
  }, [setCommentTrigger]);

  const handleAddComment = useCallback(
    async (
      file: string,
      line: LineNumber,
      body: string,
      codeContent?: string,
      side?: DiffSide,
    ): Promise<void> => {
      await addThread({
        filePath: file,
        body,
        side: side || 'new',
        line: typeof line === 'number' ? line : { start: line[0], end: line[1] },
        codeSnapshot: codeContent === undefined ? undefined : { content: codeContent },
      });
    },
    [addThread],
  );

  const sendToAgent = async () => {
    await review.send();
    await refresh();
  };
  const handleSendToAgent = async () => {
    const sending = sendToAgent();
    report(sending);
    await sending.catch(() => {});
  };

  const handleDescribeNoise = (description: string) =>
    report(handleAddComment(WHOLE_REVIEW, 1, `${NOISE_REQUEST_PREFIX} ${description}`));

  const handleNavigateToComment = (thread: CommentThread) => {
    if (!diffData) return;

    const position = findCommentPosition(thread, diffData.files);
    if (position) {
      setCursorPosition(position);
    }
  };

  const handleSelectConversation = (thread: CommentThread) => {
    const page = (diffData?.widgets ?? [])
      .filter(isPlanWidget)
      .findIndex((plan, index) => planThreadPath(plan, index) === thread.file);
    if (page >= 0) {
      setPlanFocus({ page, line: Array.isArray(thread.line) ? thread.line[0] : thread.line });
      return;
    }
    if (!widgetFilePaths.has(thread.file)) setMainView('files');
    if (filesByPath.has(thread.file)) ensureFilesRenderedUpTo(thread.file);
    handleNavigateToComment(thread);
    flashThread(thread.id);
  };

  const handleJumpToDraft = (thread: CommentThread) => {
    const asked = [...split.contents]
      .reverse()
      .find((content) =>
        [...content.general, ...content.threads].some(
          (part) => part.thread.id === thread.id && part.sent.length > 0,
        ),
      );
    if (asked) {
      setAskFocus(thread.id);
      setViewRound(asked.round.n);
      return;
    }
    setViewRound(null);
    window.setTimeout(() => handleSelectConversation(thread), 50);
  };

  const handleGlobalClick = (e: React.MouseEvent) => {
    setCursorPosition(null);

    const target = e.target as HTMLElement;
    const isCommentButton = target.closest('[data-comment-button="true"]');
    const isShiftRangeClick = e.shiftKey && target.closest('[data-diff-line-row="true"]');

    if (!isCommentButton && !isShiftRangeClick) {
      closeEmptyCommentForms(target);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-github-bg-primary">
        <div className="text-github-text-secondary text-base">Loading diff...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-github-bg-primary text-center gap-2">
        <h2 className="text-github-danger text-2xl mb-2">Error</h2>
        <p className="text-github-text-secondary text-base">{error}</p>
      </div>
    );
  }

  if (!diffData) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-github-bg-primary text-center gap-2">
        <h2 className="text-github-danger text-2xl mb-2">No data</h2>
        <p className="text-github-text-secondary text-base">No diff data available</p>
      </div>
    );
  }

  const isPiped = isPipedDiff(diffData.targetCommitish);
  const allWidgets = diffData.widgets ?? [];
  const lensWidget = allWidgets.find(
    (widget) => widget.type === 'likec4' && /^\s*\/\/\s*lens\s/m.test(widget.source),
  );
  const lensFilePath = lensWidget?.file?.path;
  const diagramViewIds = viewIdsOf(lensWidget?.source);
  const planWidgets = allWidgets.filter(isPlanWidget);
  const reviewWidgets = allWidgets.filter((widget) => !isPlanWidget(widget));
  const widgetComments: WidgetComments = {
    threadsByFile,
    showAuthorBadges,
    syntaxTheme: settings.syntaxTheme,
    onAddComment: handleAddComment,
    onRemoveThread: handleRemoveThread,
    onReplyToThread: replyToThread,
    onRemoveMessage: handleRemoveMessage,
    onUpdateMessage: updateMessage,
  };

  const threadCard = (thread: CommentThread) => (
    <CommentThreadCard
      key={thread.id}
      thread={thread}
      location={thread.file === WHOLE_REVIEW ? 'Whole change' : undefined}
      showAuthorBadges={showAuthorBadges}
      onRemoveThread={handleRemoveThread}
      onReplyToThread={replyToThread}
      onRemoveMessage={handleRemoveMessage}
      onUpdateMessage={updateMessage}
      syntaxTheme={settings.syntaxTheme}
    />
  );

  const openFile = (path: string) => {
    setMainView('files');
    window.requestAnimationFrame(() => scrollFileIntoDiffContainer(path));
  };

  const lookProps = lookPaneProps({
    submissions: submissions ?? null,
    filesByPath,
    version: diffDataVersion,
    syntaxTheme: settings.syntaxTheme,
  });

  const wholeChange: WholeChangeProps = {
    files: diffData.files,
    renderedFiles: renderedFilePaths,
    registerFile: registerLazyFileContainer,
    chunksOf: ({ path }) => chunksOf(path),
    collapsedFiles,
    onToggleCollapsed: toggleFileCollapsed,
    onExpand: isPiped ? undefined : (file, chunkIndex) => void expandLines(file, chunkIndex, 'up'),
  };

  const latestRound = rounds.at(-1);
  const openInRound = (n: number, item: string) => {
    setAskFocus(item);
    setViewRound(n);
  };

  return (
    <WordHighlightProvider>
      <DiagramViewsContext.Provider value={isMobile ? NO_DIAGRAMS : diagramViewIds}>
        <LookContext.Provider value={openLook}>
          <ThreadFooterContext.Provider value={roundFooter}>
            {viewRound === null && latestRound && (
              <ChangedLines
                files={latestChanges?.files ?? NO_CHANGES}
                addressed={addressed}
                n={latestRound.n}
                contents={split.contents}
                histories={threadHistories}
                syntaxTheme={settings.syntaxTheme}
                onOpen={openInRound}
              />
            )}
            {hasFailedToSave && <SaveFailed onDismiss={() => setHasFailedToSave(false)} />}
            {isMobile ? (
              <MobileReview
                key={viewRound ?? 'whole'}
                title={diffData.title ?? diffData.branch ?? diffData.repoName ?? 'Review'}
                wholeChange={wholeChange}
                scrollRef={diffScrollContainerRef}
                onOpenFile={scrollFileIntoDiffContainer}
                viewedFiles={viewedFiles}
                onToggleViewed={(path) => void toggleFileReviewed(path)}
                threads={normalizedThreads}
                rounds={rounds}
                histories={threadHistories}
                diagramSource={lensWidget?.source}
                alsoChanged={alsoChanged}
                round={viewRound}
                onRound={setViewRound}
                reviewKey={commentsContextKey ?? 'review'}
                syntaxTheme={settings.syntaxTheme}
                onLineComment={(filePath, line, body, content, side) =>
                  addThread({ filePath, body, side, line, codeSnapshot: { content } })
                }
                onWholeComment={(body) => handleAddComment(WHOLE_REVIEW, 1, body)}
                onReply={replyToThread}
                onRemoveMessage={handleRemoveMessage}
                onSend={handleSendToAgent}
                looks={openLooks}
                onOpenLook={showLook}
                look={lookProps}
                commitVersion={`${diffDataVersion}:${talk}`}
              />
            ) : (
              <div className="h-screen flex flex-col" onClickCapture={handleGlobalClick}>
                <ReviewBanner
                  repoName={diffData.repoName}
                  branch={diffData.branch}
                  hue={diffData.hue}
                >
                  <RoundSteps
                    rounds={rounds}
                    step={viewRound}
                    onStep={setViewRound}
                    reviewKey={commentsContextKey ?? 'review'}
                  />
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    {planWidgets.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPlanFocus({ page: 0 })}
                        title="Open the plan"
                        className="flex items-center gap-1.5 rounded-md border border-github-accent bg-github-accent/10 px-2.5 py-1 text-xs font-semibold text-github-accent hover:bg-github-accent/20"
                      >
                        <FileText size={14} />
                        View plan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="rounded p-1.5 text-github-text-secondary hover:text-github-text-primary"
                      title="Settings"
                      aria-label="Settings"
                    >
                      <Settings size={18} />
                    </button>
                  </div>
                </ReviewBanner>
                {arrival.arrived !== null &&
                  (() => {
                    const round = rounds.find((r) => r.n === arrival.arrived);
                    if (!round) return null;
                    return (
                      <ArrivalCard
                        round={round}
                        onOpen={() => setViewRound(round.n)}
                        onDismiss={arrival.dismiss}
                      />
                    );
                  })()}

                <div className="flex flex-1 overflow-hidden relative">
                  <ReviewSidebar
                    isHidden={viewRound !== null}
                    width={sidebarWidth}
                    isResizing={isResizingSidebar}
                    onResizeStart={startSidebarResize}
                    onOpenHelp={() => setIsHelpOpen(true)}
                    files={diffData.files}
                    onScrollToFile={openFile}
                    comments={cardThreads}
                    reviewedFiles={viewedFiles}
                    onToggleReviewed={toggleFileReviewed}
                    onToggleFolderReviewed={toggleFolderReviewed}
                    selectedFileIndex={cursor?.fileIndex ?? null}
                  />

                  <div className="flex min-w-0 flex-1 flex-col">
                    {viewRound !== null && (
                      <RoundAsks
                        key={viewRound}
                        n={viewRound}
                        threads={normalizedThreads}
                        rounds={rounds}
                        histories={threadHistories}
                        diagramSource={lensWidget?.source}
                        alsoChanged={alsoChanged}
                        syntaxTheme={settings.syntaxTheme}
                        reviewKey={commentsContextKey ?? 'review'}
                        onReply={replyToThread}
                        onRemoveMessage={handleRemoveMessage}
                        renderThread={threadCard}
                        onLineComment={(filePath, line, body, content) =>
                          addThread({
                            filePath,
                            body,
                            side: 'new',
                            line,
                            codeSnapshot: { content },
                          })
                        }
                        focus={askFocus}
                        onFocused={clearAskFocus}
                        onStep={setViewRound}
                        onOpenAsk={openInRound}
                        commitVersion={`${diffDataVersion}:${talk}`}
                      />
                    )}
                    {viewRound === null && (
                      <MainTabs
                        view={activeView}
                        onChange={setMainView}
                        overviewCount={reviewWidgets.length}
                        fileCount={diffData.files.length}
                      >
                        <CodeViewTabs
                          view={codeView.view}
                          isPiped={isPiped}
                          onChange={codeView.setView}
                        />
                        {(noise.hideImports || noise.hidden.length > 0) && (
                          <NoiseFilterButton
                            noise={noise}
                            onHide={(globs) => report(review.setHidden(globs))}
                            ignoreWhitespace={ignoreWhitespace}
                            onIgnoreWhitespaceChange={setIgnoreWhitespace}
                            onDescribe={handleDescribeNoise}
                          />
                        )}
                      </MainTabs>
                    )}
                    {viewRound === null && activeView === 'overview' && (
                      <div className="min-h-0 flex-1">
                        <ReviewOverview
                          widgets={reviewWidgets}
                          files={diffData.files}
                          onOpenFile={openFile}
                          comments={widgetComments}
                        />
                      </div>
                    )}
                    <DesktopWholeChange
                      {...wholeChange}
                      scrollRef={diffScrollContainerRef}
                      isHidden={viewRound !== null || activeView === 'overview'}
                      hoveredIndexRef={hoveredFileIndexRef}
                      onLoad={ensureFileRendered}
                      renderFile={(file, fileIndex) => (
                        <DiffViewer
                          file={file}
                          threads={cardsByFile.get(file.path) ?? EMPTY_COMMENT_THREADS}
                          showAuthorBadges={showAuthorBadges}
                          diffMode={diffMode}
                          reviewedFiles={viewedFiles}
                          isChangedSinceViewed={changedSinceViewedFiles.has(file.path)}
                          onToggleReviewed={handleViewedButtonToggle}
                          collapsedFiles={collapsedFiles}
                          onToggleCollapsed={toggleFileCollapsed}
                          onToggleAllCollapsed={toggleAllFilesCollapsed}
                          onAddComment={handleAddComment}
                          onRemoveThread={handleRemoveThread}
                          onReplyToThread={replyToThread}
                          onRemoveMessage={handleRemoveMessage}
                          onUpdateMessage={updateMessage}
                          syntaxTheme={settings.syntaxTheme}
                          baseCommitish={diffData.baseCommitish}
                          targetCommitish={diffData.targetCommitish}
                          cursor={cursor?.fileIndex === fileIndex ? cursor : null}
                          isFocused={cursor?.fileIndex === fileIndex}
                          fileIndex={fileIndex}
                          onLineClick={handleLineClick}
                          commentTrigger={
                            commentTrigger?.fileIndex === fileIndex ? commentTrigger : null
                          }
                          onCommentTriggerHandled={handleCommentTriggerHandled}
                          mergedChunks={wholeChange.chunksOf(file)}
                          expandLines={expandLines}
                          expandAllBetweenChunks={expandAllBetweenChunks}
                          prefetchFileContent={prefetchFileContent}
                          isExpandLoading={isExpandLoading}
                          diffVersion={diffDataVersion}
                          wantsWholeFile={!isPiped && codeView.viewOf(file.path) === 'file'}
                          wholeFile={wholeFiles.get(file.path)}
                          wholeFileUnavailableReason={wholeFileUnavailableReason(
                            file,
                            diffData.targetCommitish,
                          )}
                          onToggleWholeFile={codeView.toggleFile}
                        />
                      )}
                    >
                      {wholeChangeNotes.length > 0 && (
                        <section aria-label="On the whole change" className="space-y-3 p-4">
                          {wholeChangeNotes.map(threadCard)}
                        </section>
                      )}
                    </DesktopWholeChange>
                  </div>

                  {isLookingAround && lookAt && lookProps && (
                    <LookPane key={`${lookAt.file}:${lookAt.start}`} {...lookProps} />
                  )}
                  {lensWidget && (viewRound !== null || activeView !== 'overview') && (
                    <Suspense fallback={null}>
                      <CodeLens
                        source={lensWidget.source}
                        scrollRef={diffScrollContainerRef}
                        onComment={
                          lensFilePath
                            ? (line, body) =>
                                handleAddComment(lensFilePath, line, body, undefined, 'new')
                            : undefined
                        }
                      />
                    </Suspense>
                  )}
                </div>

                <SendBar
                  drafts={split.drafts}
                  onWholeComment={(body) =>
                    handleAddComment(WHOLE_REVIEW, 1, body, undefined, 'new')
                  }
                  onJump={handleJumpToDraft}
                  onRemove={handleRemoveMessage}
                  onSend={handleSendToAgent}
                  looks={openLooks}
                  onLook={showLook}
                  commitVersion={rounds.length === 0 ? `${diffDataVersion}:${talk}` : null}
                />

                {lookProps && !isLookingAround && (
                  <TalkBar {...lookProps} opened={opened} onLookAround={lookAround} />
                )}

                {isSettingsOpen && (
                  <SettingsModal
                    isOpen={isSettingsOpen}
                    onClose={() => setIsSettingsOpen(false)}
                    settings={settings}
                    onSettingsChange={updateSettings}
                    diffMode={diffMode}
                    onDiffModeChange={changeDiffMode}
                  />
                )}

                <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

                {planFocus && (
                  <PlanModal
                    plans={planWidgets}
                    focus={planFocus}
                    comments={widgetComments}
                    onClose={() => setPlanFocus(null)}
                  />
                )}
              </div>
            )}
          </ThreadFooterContext.Provider>
        </LookContext.Provider>
      </DiagramViewsContext.Provider>
    </WordHighlightProvider>
  );
}

export default App;

import { Settings, FileText } from 'lucide-react';
import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';

import {
  type DiffSelection,
  type DiffSide,
  type LineNumber,
  type CommentThread,
  type FileChange,
} from '../types/diff';
import { GENERAL_THREAD_PATH } from '../utils/commentFormatting';
import { type ReviewSubmissions } from '../utils/agentStatus';
import { createDiffSelection, getDiffSelectionKey } from '../utils/diffSelection';

import { ChangedLines } from './components/rounds/ChangedLines';
import { ArrivalCard, RoundSteps, useArrival, useRoundStep } from './components/rounds/RoundSteps';
import { CommentThreadCard, ThreadFooterContext } from './components/comments/CommentThreadCard';
import { RoundAsks } from './components/rounds/RoundAsks';
import { ThreadChangesFooter, viewIdsOf } from './components/rounds/RoundParts';
import { DiagramViewsContext } from './components/comments/CommentBodyRenderer';
import { LookPane } from './components/LookPane';
import { LookContext } from './contexts/LookContext';
import { MobileReview } from './mobile/MobileReview';
import { useAlsoChanged, useRounds, useThreadHistories } from './hooks/useRounds';
import { DesktopWholeChange, type WholeChangeProps } from './components/diff/DesktopWholeChange';
import { CodeViewTabs } from './components/diff/CodeViewTabs';
import { MainTabs } from './components/MainTabs';
import { ReviewSidebar } from './components/ReviewSidebar';
import { DiffViewer } from './components/diff/DiffViewer';
import { HelpModal } from './components/HelpModal';
import { NoiseFilterButton } from './components/NoiseFilterButton';
import { ReviewBanner } from './components/ReviewBanner';
import { SendBar } from './components/rounds/SendBar';
import { SettingsModal } from './components/SettingsModal';
import { WordHighlightProvider } from './contexts/WordHighlightContext';
import { useAppearanceSettings } from './hooks/useAppearanceSettings';
import { useNoiseFilter } from './hooks/useNoiseFilter';
import { useCollapsedFiles } from './hooks/useCollapsedFiles';
import { useCommentSync } from './hooks/useCommentSync';
import { useDiffData } from './hooks/useDiffData';
import { useFileChunks, useRevealedThreads } from './hooks/useFileChunks';
import { useLayoutSettings } from './hooks/useLayoutSettings';
import { useLookPane } from './hooks/useLookPane';
import { useReviewSubmissions } from './hooks/useReviewSubmissions';
import { useReviewThreads } from './hooks/useReviewThreads';
import { useDiffComments } from './hooks/useDiffComments';
import { useFileWatch } from './hooks/useFileWatch';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useLazyDiffRendering } from './hooks/useLazyDiffRendering';
import { useViewedFiles } from './hooks/useViewedFiles';
import { useViewport } from './hooks/useViewport';
import { findCommentPosition } from './utils/commentPosition';
import { useReviewUrl } from './contexts/ReviewUrlContext';
import { useLiveEvents } from './hooks/useLiveEvents';
import { closeEmptyCommentForms, flashThread } from './utils/commentDom';
import { wholeFileUnavailableReason } from './utils/fileView';
import { isPlanWidget, PlanModal, planThreadPath, type PlanFocus } from './widgets/PlanModal';
import { ReviewOverview, type WidgetComments } from './widgets/ReviewOverview';
import { NOISE_REQUEST_PREFIX } from '../utils/reviewProtocol';

// The lens brings LikeC4, so it loads only when a review has a diagram linked to its code.
const CodeLens = lazy(() => import('./widgets/CodeLens'));

const EMPTY_COMMENT_THREADS: CommentThread[] = [];
const NO_CHANGES: FileChange[] = [];
const NO_DIAGRAMS: ReadonlySet<string> = new Set();

function App() {
  const {
    rawDiffData,
    setDiffData,
    diffDataVersion,
    fetchDiffData,
    ignoreWhitespace,
    setIgnoreWhitespace,
    loading,
    error,
  } = useDiffData();
  const { diffMode, changeDiffMode, sidebarWidth, isResizingSidebar, startSidebarResize } =
    useLayoutSettings();
  const noise = useNoiseFilter(rawDiffData);
  const diffData = noise.diff;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [planFocus, setPlanFocus] = useState<PlanFocus | null>(null);
  // The whole change opens on its code, where comments go. Diagrams are a tab away.
  const [mainView, setMainView] = useState<'overview' | 'files'>('files');
  // The ask a round should open on, when you come from the list of what's going out.
  const [askFocus, setAskFocus] = useState<string | null>(null);
  const clearAskFocus = useCallback(() => setAskFocus(null), []);
  const [commitChanges, setCommitChanges] = useState(0);
  const [lookChanges, setLookChanges] = useState(0);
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

  const reviewUrl = useReviewUrl();
  const { submissions, setSubmissions } = useReviewSubmissions();
  const { settings, updateSettings, applyRemoteSettings } = useAppearanceSettings();
  useLiveEvents((event) => {
    if (event.type === 'appearanceChanged') applyRemoteSettings(event.appearance);
  });
  const { isMobile } = useViewport();

  // New diff-aware comment system
  const {
    hasLoadedComments,
    threads,
    replaceThreads,
    addThread,
    replyToThread,
    removeThread,
    removeMessage,
    updateMessage,
    clearAllComments,
  } = useDiffComments(
    resolvedSelection?.baseCommitish,
    resolvedSelection?.targetCommitish,
    diffData?.commit,
    diffData?.repositoryId, // Repository identifier for storage isolation
    resolvedSelection?.baseMode,
  );

  const commentsContextKey = useMemo(() => {
    if (!resolvedSelectionKey) {
      return null;
    }

    return `${diffData?.repositoryId ?? 'default'}:${resolvedSelectionKey}`;
  }, [diffData?.repositoryId, resolvedSelectionKey]);
  const commentSessionQueryString = useMemo(() => {
    if (!resolvedSelection) {
      return null;
    }

    const params = new URLSearchParams({
      base: resolvedSelection.baseCommitish,
      target: resolvedSelection.targetCommitish,
    });
    if (resolvedSelection.baseMode === 'merge-base') {
      params.set('baseMode', resolvedSelection.baseMode);
    }

    return params.toString();
  }, [resolvedSelection]);
  const getCommentApiUrl = useCallback(
    (path: string) => {
      const url = reviewUrl(path);
      return commentSessionQueryString ? `${url}?${commentSessionQueryString}` : url;
    },
    [commentSessionQueryString, reviewUrl],
  );
  // Each send is a round; what the agent changed after the latest one is marked in the diff.
  const { rounds, latestChanges } = useRounds(
    getCommentApiUrl,
    submissions?.count,
    diffDataVersion,
    threads,
  );
  const { lookAt, setLookAt, openLooks, openLook, lookPaneProps } = useLookPane({
    getCommentApiUrl,
    lookChanges,
    threads,
    addThread,
  });
  // Each comment's history, from saved copies of the code: where its lines are now and what changed near them.
  const threadHistories = useThreadHistories(
    getCommentApiUrl,
    diffDataVersion,
    rounds.length,
    threads.length,
  );
  // Which round the diff shows on its own, or null for the whole change.
  const [viewRound, setViewRound] = useRoundStep(rounds);
  const arrival = useArrival(rounds, viewRound);
  const alsoChanged = useAlsoChanged(getCommentApiUrl, viewRound, diffDataVersion);
  const roundFooter = useCallback(
    (thread: CommentThread) =>
      // Nothing can have happened to a comment that hasn't gone out.
      thread.isUnsent && thread.messages.length === 1 ? null : (
        <ThreadChangesFooter history={threadHistories[thread.id]} only={viewRound ?? undefined} />
      ),
    [threadHistories, viewRound],
  );

  // Viewed files management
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
    diffData?.repositoryId, // Repository identifier for storage isolation
    settings.autoViewedPatterns,
    resolvedSelection?.baseMode,
  );

  const { syncThreadsToServer, handleCommentsChanged } = useCommentSync({
    getCommentApiUrl,
    commentsContextKey,
    hasLoadedComments,
    threads,
    replaceThreads,
    shouldClear: diffData?.clearComments,
    clearAllComments,
    clearViewedFiles,
  });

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
    threads,
    threadHistories,
    rounds,
    lastSubmittedAt: submissions?.lastSubmittedAt,
    navigableFiles,
    filesByPath,
    widgetFilePaths,
  });
  useRevealedThreads({ threadsByFile, filesByPath, chunksOf, diffDataVersion, expandLines });

  // State to trigger comment creation from keyboard
  const [commentTrigger, setCommentTrigger] = useState<{
    fileIndex: number;
    chunkIndex: number;
    lineIndex: number;
  } | null>(null);
  // The latest threads, so a send right after a new message includes it.
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  // File watch for reload functionality - initialize with callback
  const { shouldReload, reload } = useFileWatch({
    onReload: fetchDiffData,
    onCommentsChanged: handleCommentsChanged,
    onNoiseChanged: noise.reload,
    onCommitChanged: () => setCommitChanges((count) => count + 1),
    onLooksChanged: () => setLookChanges((count) => count + 1),
  });

  // The page always shows the branch as it is now. Only a comment being written holds it back.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!shouldReload) return;
    const tryReload = () => {
      if (!document.querySelector('form[data-empty="false"]')) void reloadRef.current();
    };
    const timer = setInterval(tryReload, 1000);
    tryReload();
    return () => clearInterval(timer);
  }, [shouldReload]);

  // Track which file the mouse is over so `v` works without a cursor
  const hoveredFileIndexRef = useRef<number | null>(null);
  const getHoveredFileIndex = useCallback(() => hoveredFileIndexRef.current, []);

  const { cursor, isHelpOpen, setIsHelpOpen, setCursorPosition, rememberFilePosition } =
    useKeyboardNavigation({
      files: navigableFiles,
      comments: cardThreads,
      viewMode: diffMode,
      reviewedFiles: viewedFiles,
      onToggleReviewed: toggleFileReviewed,
      onToggleWholeFile: toggleWholeFile,
      getHoveredFileIndex,
      // A round has its own keys; `[` and `]` step rounds once there are any.
      enabled: viewRound === null && lookAt === null,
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
      onRefresh: () => {
        void reload();
      },
    });

  // Viewed button in the diff header: silently remember the toggled file as
  // the navigation position, so keyboard navigation resumes from it without
  // showing any keyboard UI for a mouse interaction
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

  useEffect(() => {
    if (!diffData || !cursor) return;

    const filePath = diffData.files[cursor.fileIndex]?.path;
    if (!filePath || renderedFilePaths.has(filePath)) return;

    ensureFilesRenderedUpTo(filePath);
    requestAnimationFrame(() => {
      setCursorPosition(cursor);
    });
  }, [cursor, diffData, ensureFilesRenderedUpTo, renderedFilePaths, setCursorPosition]);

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
    (
      file: string,
      line: LineNumber,
      body: string,
      codeContent?: string,
      side?: DiffSide,
    ): Promise<void> => {
      addThread({
        filePath: file,
        body,
        side: side || 'new',
        line: typeof line === 'number' ? line : { start: line[0], end: line[1] },
        codeSnapshot:
          codeContent !== undefined
            ? {
                content: codeContent,
                language: undefined,
              }
            : undefined,
      });
      return Promise.resolve();
    },
    [addThread],
  );

  const handleSendToAgent = async () => {
    try {
      await syncThreadsToServer(threadsRef.current);
      const response = await fetch(reviewUrl('/api/review-submissions'), { method: 'POST' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const data = (await response.json().catch(() => null)) as Partial<ReviewSubmissions> | null;
      if (typeof data?.count === 'number') setSubmissions(data as ReviewSubmissions);
    } catch (error) {
      console.error('Failed to send comments to the agent:', error);
    }
  };

  // Asks the agent to hide what the reviewer described. It waits in the bar like any comment.
  const handleDescribeNoise = async (description: string) => {
    await handleAddComment(
      GENERAL_THREAD_PATH,
      1,
      `${NOISE_REQUEST_PREFIX} ${description}`,
      undefined,
      'new',
    );
  };

  const handleReplyToThread = useCallback(
    (threadId: string, body: string): Promise<void> => {
      replyToThread({ threadId, body });
      return Promise.resolve();
    },
    [replyToThread],
  );

  const handleNavigateToComment = (thread: CommentThread) => {
    if (!diffData) return;

    const position = findCommentPosition(thread, diffData.files);
    if (position) {
      setCursorPosition(position);
    }
  };

  // Jumps to a thread in the whole change and flashes it, so the eye lands on it.
  const handleSelectConversation = (thread: CommentThread) => {
    // A plan thread opens its page and scrolls to the block.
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

  // Goes to where an unsent comment is: a follow-up on its ask, a new comment on its line.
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
    // The whole change has to be on screen before it can scroll.
    window.setTimeout(() => handleSelectConversation(thread), 50);
  };

  const handleGlobalClick = (e: React.MouseEvent) => {
    // Clear cursor position
    setCursorPosition(null);

    // Check if clicking on a comment button
    const target = e.target as HTMLElement;
    const isCommentButton = target.closest('[data-comment-button="true"]');
    const isShiftRangeClick = e.shiftKey && target.closest('[data-diff-line-row="true"]');

    // Close empty comment forms (unless clicking on a comment button)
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
    onRemoveThread: removeThread,
    onReplyToThread: handleReplyToThread,
    onRemoveMessage: removeMessage,
    onUpdateMessage: updateMessage,
  };

  const threadCard = (thread: CommentThread) => (
    <CommentThreadCard
      key={thread.id}
      thread={thread}
      location={thread.file === GENERAL_THREAD_PATH ? 'Whole change' : undefined}
      showAuthorBadges={showAuthorBadges}
      onRemoveThread={removeThread}
      onReplyToThread={handleReplyToThread}
      onRemoveMessage={removeMessage}
      onUpdateMessage={updateMessage}
      syntaxTheme={settings.syntaxTheme}
    />
  );

  const activeView = reviewWidgets.length > 0 ? mainView : 'files';
  const openFile = (path: string) => {
    setMainView('files');
    window.requestAnimationFrame(() => scrollFileIntoDiffContainer(path));
  };

  const lookProps = lookPaneProps({
    submissions,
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
    onExpand: (file, chunkIndex) => void expandLines(file, chunkIndex, 'up'),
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
                roundDiffUrl={getCommentApiUrl(`/api/rounds/${latestRound.n}/diff`)}
                syntaxTheme={settings.syntaxTheme}
                onOpen={openInRound}
              />
            )}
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
                  addThread({ filePath, body, side, line, codeSnapshot: { content } }).id
                }
                onWholeComment={(body) =>
                  void handleAddComment(GENERAL_THREAD_PATH, 1, body, undefined, 'new')
                }
                onReply={(threadId, body) => void handleReplyToThread(threadId, body)}
                onRemoveMessage={removeMessage}
                onSend={handleSendToAgent}
                looks={openLooks}
                onOpenLook={setLookAt}
                look={lookProps}
                commitVersion={`${diffDataVersion}:${commitChanges}`}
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
                        roundDiffUrl={(n) => getCommentApiUrl(`/api/rounds/${n}/diff`)}
                        onReply={handleReplyToThread}
                        onRemoveMessage={removeMessage}
                        renderThread={threadCard}
                        onLineComment={(filePath, line, body, content) =>
                          addThread({
                            filePath,
                            body,
                            side: 'new',
                            line,
                            codeSnapshot: { content },
                          }).id
                        }
                        focus={askFocus}
                        onFocused={clearAskFocus}
                        onStep={setViewRound}
                        onOpenAsk={openInRound}
                        commitVersion={`${diffDataVersion}:${commitChanges}`}
                      />
                    )}
                    {viewRound === null && (
                      <MainTabs
                        view={activeView}
                        onChange={setMainView}
                        overviewCount={reviewWidgets.length}
                        fileCount={diffData.files.length}
                      >
                        <CodeViewTabs view={codeView.view} onChange={codeView.setView} />
                        {/* Hidden code is never hidden quietly: the control shows while anything is. */}
                        {(noise.hideImports || noise.hiddenPaths.length > 0) && (
                          <NoiseFilterButton
                            noise={noise}
                            ignoreWhitespace={ignoreWhitespace}
                            onIgnoreWhitespaceChange={setIgnoreWhitespace}
                            onDescribe={(description) => void handleDescribeNoise(description)}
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
                          onRemoveThread={removeThread}
                          onReplyToThread={handleReplyToThread}
                          onRemoveMessage={removeMessage}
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
                          wantsWholeFile={codeView.viewOf(file.path) === 'file'}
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

                  {lookAt && lookProps && (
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
                    handleAddComment(GENERAL_THREAD_PATH, 1, body, undefined, 'new')
                  }
                  onJump={handleJumpToDraft}
                  onRemove={removeMessage}
                  onSend={handleSendToAgent}
                  looks={openLooks}
                  onLook={setLookAt}
                  commitVersion={rounds.length === 0 ? `${diffDataVersion}:${commitChanges}` : null}
                />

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

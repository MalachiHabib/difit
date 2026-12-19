import {
  Columns,
  AlignLeft,
  Settings,
  PanelLeftClose,
  PanelLeft,
  PanelRight,
  PanelRightClose,
  Keyboard,
  Shapes,
  FileText,
  FileCode,
} from 'lucide-react';
import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react';

import {
  type DiffCommentThread,
  type DiffResponse,
  type DiffSelection,
  type DiffViewMode,
  type DiffSide,
  type LineNumber,
  type CommentThread,
  type RevisionsResponse,
} from '../types/diff';
import { DEFAULT_DIFF_VIEW_MODE, normalizeDiffViewMode } from '../utils/diffMode';
import { GENERAL_THREAD_PATH, isPlanThreadPath } from '../utils/commentFormatting';
import { mergeCommentThreads } from '../utils/commentImports';
import { getReviewAskTag } from '../utils/reviewAsks';
import type { ReviewSubmissions } from '../utils/agentStatus';
import {
  createDiffSelection,
  diffSelectionsEqual,
  getDiffSelectionKey,
  normalizeBaseMode,
} from '../utils/diffSelection';

import { CommentsDropdown } from './components/CommentsDropdown';
import { CommitPanel } from './components/CommitPanel';
import { CommentsListModal } from './components/CommentsListModal';
import { ConversationsPanel } from './components/ConversationsPanel';
import { ThreadFooterContext } from './components/CommentThreadCard';
import { ChangedLines } from './components/Rounds';
import { asMergedChunks, roundThreadsByFile, useRoundDiff } from './components/RoundView';
import { ArrivalCard, RoundSteps, useArrival, useRoundStep } from './components/RoundSteps';
import { RoundSummary } from './components/RoundSummary';
import { ThreadChangesFooter, viewIdsOf } from './components/RoundParts';
import { DiagramViewsContext } from './components/CommentBodyRenderer';
import { splitRounds, useAlsoChanged, useRounds, useThreadHistories } from './hooks/useRounds';
import { DiffQuickMenu } from './components/DiffQuickMenu';
import { DiffViewer } from './components/DiffViewer';
import { FileList } from './components/FileList';
import { HelpModal } from './components/HelpModal';
import { NoiseFilterButton } from './components/NoiseFilterButton';
import { ReloadButton } from './components/ReloadButton';
import { ReviewBanner } from './components/ReviewBanner';
import { RevisionDetailModal } from './components/RevisionDetailModal';
import { SettingsModal } from './components/SettingsModal';
import { SparkleAnimation } from './components/SparkleAnimation';
import { WordHighlightProvider } from './contexts/WordHighlightContext';
import { useAppearanceSettings } from './hooks/useAppearanceSettings';
import { useNoiseFilter } from './hooks/useNoiseFilter';
import { useDiffComments } from './hooks/useDiffComments';
import { useExpandedLines, type MergedChunk } from './hooks/useExpandedLines';
import { useFileWatch } from './hooks/useFileWatch';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useLazyDiffRendering } from './hooks/useLazyDiffRendering';
import { useViewedFiles } from './hooks/useViewedFiles';
import { useViewport } from './hooks/useViewport';
import { fetchClientSettings, saveClientSettings } from './services/userSettings';
import { hasMultipleCommentAuthors } from './utils/commentAuthors';
import { getNewMessageIds, isUnsent } from './utils/commentFreshness';
import { copyTextToClipboard } from './utils/clipboard';
import { getFileElementId } from './utils/domUtils';
import { findCommentPosition } from './utils/navigation/positionHelpers';
import { resolveEventSourceUrl } from './utils/eventSourceUrl';
import {
  EMPTY_MERGED_CHUNKS_STATE,
  buildMergedChunksState,
  getMergedChunksForVersion,
} from './utils/mergedChunks';
import { buildFileLineIndex, isThreadOutdated } from './utils/outdatedComments';
import { isPlanWidget, PlanModal, planThreadPath, type PlanFocus } from './widgets/PlanModal';
import { ReviewOverview, type WidgetComments } from './widgets/ReviewOverview';
import { NOISE_REQUEST_PREFIX } from '../utils/reviewProtocol';

// The lens brings LikeC4, so it loads only when a review has a diagram linked to its code.
const CodeLens = lazy(() => import('./widgets/CodeLens'));

const EMPTY_COMMENT_THREADS: CommentThread[] = [];
const EMPTY_MERGED_CHUNKS: MergedChunk[] = [];
const DIFF_VIEW_MODE_STORAGE_KEY = 'difit.diffViewMode';
const SIDEBAR_WIDTH_STORAGE_KEY = 'difit.sidebarWidth';
const SIDEBAR_OPEN_STORAGE_KEY = 'difit.sidebarOpen';
const CONVERSATIONS_OPEN_STORAGE_KEY = 'difit.conversationsOpen';
const SIDEBAR_MIN_WIDTH = 200;
const SIDEBAR_MAX_WIDTH = 600;
const SIDEBAR_DEFAULT_WIDTH = 280;

const parseDiffViewMode = (value: unknown): DiffViewMode | null => {
  switch (value) {
    case 'split':
    case 'side-by-side':
    case 'unified':
    case 'inline':
      return normalizeDiffViewMode(value);
    default:
      return null;
  }
};

const getStoredDiffViewMode = (): DiffViewMode | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    return parseDiffViewMode(window.localStorage.getItem(DIFF_VIEW_MODE_STORAGE_KEY));
  } catch {
    return null;
  }
};

const getInitialDiffViewMode = () => getStoredDiffViewMode() ?? DEFAULT_DIFF_VIEW_MODE;

const clampSidebarWidth = (width: number) =>
  Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width));

const getStoredSidebarWidth = (): number | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  const stored = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
  if (!stored) {
    return null;
  }
  const parsed = Number.parseInt(stored, 10);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return clampSidebarWidth(parsed);
};

const getInitialSidebarWidth = () => getStoredSidebarWidth() ?? SIDEBAR_DEFAULT_WIDTH;

const getStoredSidebarOpen = (): boolean | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  const stored = window.localStorage.getItem(SIDEBAR_OPEN_STORAGE_KEY);
  if (stored === 'true') {
    return true;
  }
  if (stored === 'false') {
    return false;
  }
  return null;
};

const getInitialFileTreeOpen = () => getStoredSidebarOpen() ?? true;

function App() {
  const [rawDiffData, setDiffData] = useState<DiffResponse | null>(null);
  const noise = useNoiseFilter(rawDiffData);
  const diffData = noise.diff;
  const [diffDataVersion, setDiffDataVersion] = useState(0);
  const [diffMode, setDiffMode] = useState<DiffViewMode>(getInitialDiffViewMode);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCopiedAll, setIsCopiedAll] = useState(false);
  const [isSentToAgent, setIsSentToAgent] = useState(false);
  const [isAgentWorking, setIsAgentWorking] = useState(false);
  const [submissions, setSubmissions] = useState<ReviewSubmissions | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(getInitialSidebarWidth);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFileTreeOpen, setIsFileTreeOpen] = useState(getInitialFileTreeOpen);
  const [isDragging, setIsDragging] = useState(false);
  const [showSparkles, setShowSparkles] = useState(false);
  const [hasTriggeredSparkles, setHasTriggeredSparkles] = useState(false);
  const [isCommentsListOpen, setIsCommentsListOpen] = useState(false);
  const [planFocus, setPlanFocus] = useState<PlanFocus | null>(null);
  // Null until the reviewer picks a tab, so a review with diagrams opens on the overview.
  const [mainView, setMainView] = useState<'overview' | 'files' | null>(null);
  const [isConversationsOpen, setIsConversationsOpen] = useState(
    () => window.localStorage.getItem(CONVERSATIONS_OPEN_STORAGE_KEY) !== 'false',
  );
  const toggleConversations = (open: boolean) => {
    setIsConversationsOpen(open);
    window.localStorage.setItem(CONVERSATIONS_OPEN_STORAGE_KEY, String(open));
  };
  const [isRevisionModalOpen, setIsRevisionModalOpen] = useState(false);
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(new Set());
  const collapsedInitializedRef = useRef(false);
  const diffScrollContainerRef = useRef<HTMLElement | null>(null);

  // Revision selector state
  const [revisionOptions, setRevisionOptions] = useState<RevisionsResponse | null>(null);
  const [selectedRevision, setSelectedRevision] = useState<DiffSelection>(
    createDiffSelection('', ''),
  );
  const [resolvedBaseRevision, setResolvedBaseRevision] = useState<string>('');
  const [resolvedTargetRevision, setResolvedTargetRevision] = useState<string>('');
  const hasUserSelectedRevisionRef = useRef(false);
  const currentRequestedBaseModeRef = useRef(selectedRevision.baseMode);
  currentRequestedBaseModeRef.current = diffData?.requestedBaseMode ?? selectedRevision.baseMode;
  const selectedRevisionRef = useRef(selectedRevision);
  selectedRevisionRef.current = selectedRevision;
  const diffRequestIdRef = useRef(0);
  const activeDiffAbortControllerRef = useRef<AbortController | null>(null);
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

  const { settings, updateSettings } = useAppearanceSettings();
  const { isMobile, isDesktop } = useViewport();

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
    generateAllCommentsPrompt,
  } = useDiffComments(
    resolvedSelection?.baseCommitish,
    resolvedSelection?.targetCommitish,
    diffData?.commit, // Using commit as currentCommitHash
    undefined, // branchToHash map - could be populated from server data
    diffData?.repositoryId, // Repository identifier for storage isolation
    resolvedSelection?.baseMode,
  );

  const showMobileCommentsBar = isMobile && threads.length > 0;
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
      if (!commentSessionQueryString) {
        return path;
      }
      return `${path}?${commentSessionQueryString}`;
    },
    [commentSessionQueryString],
  );
  // Each send is a round; what the agent changed after the latest one is marked in the diff.
  const { rounds, latestChanges, changesBetween } = useRounds(
    getCommentApiUrl,
    submissions?.count,
    diffDataVersion,
    threads,
  );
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
  const [roundTab, setRoundTab] = useState<'summary' | 'changes'>('summary');
  useEffect(() => setRoundTab('summary'), [viewRound]);
  const roundFiles = useRoundDiff(getCommentApiUrl, viewRound, diffDataVersion);
  const alsoChanged = useAlsoChanged(getCommentApiUrl, viewRound, diffDataVersion);
  const roundFooter = useCallback(
    (thread: CommentThread) => (
      <ThreadChangesFooter history={threadHistories[thread.id]} only={viewRound ?? undefined} />
    ),
    [threadHistories, viewRound],
  );
  const [bootstrappedCommentsKey, setBootstrappedCommentsKey] = useState<string | null>(null);
  const hasBootstrappedComments =
    commentsContextKey !== null && commentsContextKey === bootstrappedCommentsKey;
  const bootstrappingCommentsKeyRef = useRef<string | null>(null);
  const skipNextCommentSyncRef = useRef(false);
  // Last server comment version seen; echoed back as baseVersion so the server can detect concurrent writes.
  const serverCommentVersionRef = useRef<number | null>(null);
  const pendingBootstrapAfterLocalResetRef = useRef(false);

  useEffect(() => {
    if (commentsContextKey !== bootstrappedCommentsKey) {
      skipNextCommentSyncRef.current = false;
    }
  }, [bootstrappedCommentsKey, commentsContextKey]);

  const fetchServerThreads = useCallback(async (): Promise<DiffCommentThread[]> => {
    const response = await fetch(getCommentApiUrl('/api/comments-json'));
    if (!response.ok) {
      throw new Error(`Failed to fetch comments: ${response.status} ${response.statusText}`);
    }

    const payload = (await response.json()) as {
      version?: number;
      threads?: DiffCommentThread[];
    };
    if (typeof payload.version === 'number') {
      serverCommentVersionRef.current = payload.version;
    }
    return Array.isArray(payload.threads) ? payload.threads : [];
  }, [getCommentApiUrl]);

  const syncThreadsToServer = useCallback(
    async (nextThreads: DiffCommentThread[]) => {
      const response = await fetch(getCommentApiUrl('/api/comments'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threads: nextThreads,
          baseVersion: serverCommentVersionRef.current ?? undefined,
        }),
      });
      if (!response.ok) {
        return;
      }

      const result = (await response.json()) as {
        version?: number;
        merged?: boolean;
        threads?: DiffCommentThread[];
      };
      if (typeof result.version === 'number') {
        serverCommentVersionRef.current = result.version;
      }
      // Server merged in a concurrent change; adopt it so we don't push a stale set back.
      if (result.merged && Array.isArray(result.threads)) {
        skipNextCommentSyncRef.current = true;
        replaceThreads(result.threads);
      }
    },
    [getCommentApiUrl, replaceThreads],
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
    undefined,
    diffData?.files,
    diffData?.repositoryId, // Repository identifier for storage isolation
    settings.autoViewedPatterns,
    resolvedSelection?.baseMode,
  );

  // Reset initialization flag when diff context changes
  useEffect(() => {
    collapsedInitializedRef.current = false;
  }, [diffData?.repositoryId, resolvedSelectionKey, diffData?.commit]);

  // Initialize collapsed files from viewed files (only once per diff)
  useEffect(() => {
    if (!collapsedInitializedRef.current && hasLoadedInitialViewedFiles) {
      setCollapsedFiles(new Set(viewedFiles));
      collapsedInitializedRef.current = true;
    }
  }, [viewedFiles, hasLoadedInitialViewedFiles]);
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

  const toggleFileReviewed = useCallback(
    async (filePath: string) => {
      if (!diffData) return;

      const file = diffData.files.find((f) => f.path === filePath);
      if (!file) return;

      const wasViewed = viewedFiles.has(filePath);
      // Measure before the collapse re-renders: only re-anchor the header when
      // the user is scrolled past it (deep inside a long file), so the viewport
      // doesn't land in unrelated content after collapsing (#164). If the header
      // is already visible, stay stationary and let files below fill up (#402).
      const shouldScrollToHeader = !wasViewed && isFileScrolledPastContainerTop(filePath);
      await toggleFileViewed(filePath, file);

      // Update collapsed state based on viewed state
      setCollapsedFiles((prev) => {
        const newSet = new Set(prev);
        if (!wasViewed) {
          // Marking as viewed -> collapse the file
          newSet.add(filePath);
        } else {
          // Marking as not viewed -> expand the file
          newSet.delete(filePath);
        }
        return newSet;
      });

      if (shouldScrollToHeader) {
        setTimeout(() => {
          scrollFileIntoDiffContainer(filePath);
        }, 100);
      }
    },
    [
      diffData,
      isFileScrolledPastContainerTop,
      scrollFileIntoDiffContainer,
      toggleFileViewed,
      viewedFiles,
    ],
  );

  const toggleFolderReviewed = useCallback(
    async (folderPath: string, reviewed: boolean) => {
      if (!diffData) return;

      const folderFiles = diffData.files.filter((file) => file.path.startsWith(`${folderPath}/`));
      if (folderFiles.length === 0) return;

      await setFilesViewed(folderFiles, reviewed);

      // Keep the collapse state of every file in the folder in sync with its viewed state
      setCollapsedFiles((prev) => {
        const newSet = new Set(prev);
        folderFiles.forEach((file) => {
          if (reviewed) {
            newSet.add(file.path);
          } else {
            newSet.delete(file.path);
          }
        });
        return newSet;
      });
    },
    [diffData, setFilesViewed],
  );

  const toggleFileCollapsed = useCallback((filePath: string) => {
    setCollapsedFiles((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(filePath)) {
        newSet.delete(filePath);
      } else {
        newSet.add(filePath);
      }
      return newSet;
    });
  }, []);

  const toggleAllFilesCollapsed = useCallback(
    (shouldCollapse: boolean) => {
      if (!diffData) return;

      if (shouldCollapse) {
        // Collapse all files
        setCollapsedFiles(new Set(diffData.files.map((f) => f.path)));
      } else {
        // Expand all files
        setCollapsedFiles(new Set());
      }
    },
    [diffData],
  );

  const handleMobileFileSelected = useCallback(() => {
    setIsFileTreeOpen(false);
  }, []);

  const handleDiffModeChange = useCallback((mode: DiffViewMode) => {
    setDiffMode(mode);
    try {
      window.localStorage.setItem(DIFF_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore localStorage errors (e.g. disabled storage).
    }
    saveClientSettings({ diffViewMode: mode });
  }, []);

  // Lift expand state to App level so navigation and rendering share the same merged chunks
  const {
    isLoading: isExpandLoading,
    expandLines,
    expandAllBetweenChunks,
    prefetchFileContent,
    getMergedChunks,
    lastUpdatedAt,
  } = useExpandedLines({
    baseCommitish: diffData?.baseCommitish,
    targetCommitish: diffData?.targetCommitish,
    diffIdentity: diffDataVersion,
  });

  const getMergedChunksRef = useRef(getMergedChunks);
  useEffect(() => {
    getMergedChunksRef.current = getMergedChunks;
  }, [getMergedChunks]);

  const [mergedChunksState, setMergedChunksState] = useState(EMPTY_MERGED_CHUNKS_STATE);
  const filesByPath = useMemo(() => {
    const map = new Map<string, DiffResponse['files'][number]>();
    diffData?.files.forEach((file) => {
      map.set(file.path, file);
    });
    return map;
  }, [diffData]);

  // Recompute merged chunks for the current fetched diff only.
  useEffect(() => {
    if (!diffData) {
      setMergedChunksState(EMPTY_MERGED_CHUNKS_STATE);
      return;
    }

    setMergedChunksState(
      buildMergedChunksState(diffDataVersion, renderedFilePaths, filesByPath, (file) =>
        getMergedChunksRef.current(file),
      ),
    );
  }, [diffData, diffDataVersion, filesByPath, renderedFilePaths, lastUpdatedAt]);

  // Create files with merged chunks for keyboard navigation
  const navigableFiles = useMemo(() => {
    if (!diffData) return [];
    return diffData.files.map((file) => ({
      ...file,
      chunks:
        getMergedChunksForVersion(mergedChunksState, diffDataVersion, file.path) || file.chunks,
    }));
  }, [diffData, diffDataVersion, mergedChunksState]);

  const fileLineIndexByPath = useMemo(() => {
    const map = new Map<string, ReturnType<typeof buildFileLineIndex>>();
    navigableFiles.forEach((file) => {
      map.set(file.path, buildFileLineIndex(file));
    });
    return map;
  }, [navigableFiles]);

  const widgetFilePaths = useMemo(
    () => new Set((diffData?.widgets ?? []).flatMap((widget) => widget.file?.path ?? [])),
    [diffData],
  );

  const normalizedThreads = useMemo<CommentThread[]>(
    () =>
      threads.map((written) => {
        // A comment stays on the code it was written about as lines move above or inside it.
        const pinned = threadHistories[written.id];
        const thread: DiffCommentThread =
          pinned && written.position.side !== 'old'
            ? {
                ...written,
                position: {
                  ...written.position,
                  line:
                    pinned.start === pinned.end
                      ? pinned.start
                      : { start: pinned.start, end: pinned.end },
                },
              }
            : written;
        const newMessageIds = getNewMessageIds(thread.messages, submissions?.lastSubmittedAt);
        return {
          id: thread.id,
          file: thread.filePath,
          line:
            typeof thread.position.line === 'number'
              ? thread.position.line
              : ([thread.position.line.start, thread.position.line.end] as [number, number]),
          side: thread.position.side,
          createdAt: thread.createdAt,
          updatedAt: thread.updatedAt,
          codeContent: thread.codeSnapshot?.content,
          // Plan, general and diagram source threads have no file in the diff, so they never go out of date.
          isOutdated:
            !isPlanThreadPath(thread.filePath) &&
            thread.filePath !== GENERAL_THREAD_PATH &&
            !widgetFilePaths.has(thread.filePath) &&
            isThreadOutdated(thread, fileLineIndexByPath.get(thread.filePath)),
          isNew: newMessageIds.length > 0,
          newMessageIds,
          isUnsent: isUnsent(thread.messages.at(-1), submissions?.lastSubmittedAt),
          messages: thread.messages,
          category: thread.category,
          tags: thread.tags,
        };
      }),
    [threads, threadHistories, fileLineIndexByPath, widgetFilePaths, submissions?.lastSubmittedAt],
  );
  // Conversations follow the diff's file order, then line, so the panel reads top to bottom like the page.
  const sortedConversationThreads = useMemo(() => {
    const fileOrder = new Map(diffData?.files.map((file, index) => [file.path, index]));
    const startLine = (thread: CommentThread) =>
      Array.isArray(thread.line) ? thread.line[0] : thread.line;
    return [...normalizedThreads].sort(
      (a, b) =>
        (fileOrder.get(a.file) ?? -1) - (fileOrder.get(b.file) ?? -1) ||
        a.file.localeCompare(b.file) ||
        startLine(a) - startLine(b),
    );
  }, [normalizedThreads, diffData]);
  const showAuthorBadges = useMemo(
    () => hasMultipleCommentAuthors(normalizedThreads.flatMap((thread) => thread.messages)),
    [normalizedThreads],
  );
  const roundThreads = useMemo(
    () =>
      viewRound === null
        ? new Map<string, CommentThread[]>()
        : roundThreadsByFile(normalizedThreads, rounds, threadHistories, viewRound),
    [viewRound, normalizedThreads, rounds, threadHistories],
  );
  // With a round picked, the side panel lists only that round's comments.
  const roundPanelThreads = useMemo(() => {
    if (viewRound === null) return [];
    const content = splitRounds(sortedConversationThreads, rounds).contents.find(
      (c) => c.round.n === viewRound,
    );
    return [...(content?.general ?? []), ...(content?.threads ?? [])].map((part) => part.thread);
  }, [viewRound, sortedConversationThreads, rounds]);
  const threadsByFile = useMemo(() => {
    const map = new Map<string, CommentThread[]>();
    normalizedThreads.forEach((thread) => {
      const entry = map.get(thread.file);
      if (entry) {
        entry.push(thread);
      } else {
        map.set(thread.file, [thread]);
      }
    });
    return map;
  }, [normalizedThreads]);

  // State to trigger comment creation from keyboard
  const [commentTrigger, setCommentTrigger] = useState<{
    fileIndex: number;
    chunkIndex: number;
    lineIndex: number;
  } | null>(null);
  // The latest threads, so a send right after a new message includes it.
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const fetchDiffDataRef = useRef<((selection?: DiffSelection) => Promise<void>) | null>(null);
  const handleWatchReload = useCallback(async () => {
    await fetchDiffDataRef.current?.();
  }, []);
  const handleCommentsChanged = useCallback(async () => {
    try {
      const serverThreads = await fetchServerThreads();
      skipNextCommentSyncRef.current = true;
      replaceThreads(serverThreads);
      if (commentsContextKey) {
        setBootstrappedCommentsKey(commentsContextKey);
      }
    } catch (commentsError) {
      console.error('Failed to refresh comments from server:', commentsError);
    }
  }, [commentsContextKey, fetchServerThreads, replaceThreads]);

  // File watch for reload functionality - initialize with callback
  const { shouldReload, reload, watchState } = useFileWatch(
    handleWatchReload,
    handleCommentsChanged,
    noise.reload,
  );

  // Track which file the mouse is over so `v` works without a cursor
  const hoveredFileIndexRef = useRef<number | null>(null);
  const getHoveredFileIndex = useCallback(() => hoveredFileIndexRef.current, []);

  const { cursor, isHelpOpen, setIsHelpOpen, setCursorPosition, rememberFilePosition } =
    useKeyboardNavigation({
      files: navigableFiles,
      comments: normalizedThreads,
      viewMode: diffMode,
      reviewedFiles: viewedFiles,
      onToggleReviewed: toggleFileReviewed,
      getHoveredFileIndex,
      onCreateComment: () => {
        if (cursor) {
          setCommentTrigger({
            fileIndex: cursor.fileIndex,
            chunkIndex: cursor.chunkIndex,
            lineIndex: cursor.lineIndex,
          });
        }
      },
      onCopyAllComments: () => {
        if (threads.length > 0) {
          void handleCopyAllComments();
        }
      },
      onDeleteAllComments: () => {
        if (threads.length > 0 && confirm('Delete all comments?')) {
          clearAllComments();
        }
      },
      onShowCommentsList: () => {
        setIsCommentsListOpen(true);
      },
      onRefresh: () => {
        reload();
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

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = Math.max(
        SIDEBAR_MIN_WIDTH,
        Math.min(SIDEBAR_MAX_WIDTH, startWidth + (e.clientX - startX)),
      );
      setSidebarWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const fetchDiffData = useCallback(
    async (selection?: DiffSelection) => {
      const requestId = diffRequestIdRef.current + 1;
      diffRequestIdRef.current = requestId;
      activeDiffAbortControllerRef.current?.abort();
      const controller = new AbortController();
      activeDiffAbortControllerRef.current = controller;
      try {
        const requestedSelection =
          selection ??
          (hasUserSelectedRevisionRef.current ? selectedRevisionRef.current : undefined);
        const params = new URLSearchParams({
          ignoreWhitespace: String(ignoreWhitespace),
        });
        if (requestedSelection?.baseCommitish) params.set('base', requestedSelection.baseCommitish);
        if (requestedSelection?.targetCommitish)
          params.set('target', requestedSelection.targetCommitish);
        if (requestedSelection?.baseMode === 'merge-base')
          params.set('baseMode', requestedSelection.baseMode);

        const response = await fetch(`/api/diff?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Failed to fetch diff data');
        const data = (await response.json()) as DiffResponse;
        if (diffRequestIdRef.current !== requestId) {
          return;
        }
        setDiffData(data);
        setDiffDataVersion((prev) => prev + 1);
        if (data.title) document.title = data.title;
        else if (data.branch) document.title = `${data.branch} · difit`;

        // Update resolved revision state from server response
        setResolvedBaseRevision(
          data.baseCommitish && data.requestedBaseMode !== 'merge-base' ? data.baseCommitish : '',
        );
        if (data.targetCommitish) setResolvedTargetRevision(data.targetCommitish);

        if (!hasUserSelectedRevisionRef.current) {
          const requestedBase = data.requestedBaseCommitish ?? data.baseCommitish;
          const requestedTarget = data.requestedTargetCommitish ?? data.targetCommitish;
          if (requestedBase && requestedTarget) {
            setSelectedRevision(
              createDiffSelection(requestedBase, requestedTarget, data.requestedBaseMode),
            );
          }
        }

        // Lock files are now automatically marked as viewed by useViewedFiles hook
      } catch (err) {
        if ((err as { name?: string } | null)?.name === 'AbortError') {
          return;
        }
        if (diffRequestIdRef.current !== requestId) {
          return;
        }
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        if (activeDiffAbortControllerRef.current === controller) {
          activeDiffAbortControllerRef.current = null;
        }
        if (diffRequestIdRef.current === requestId) {
          setLoading(false);
        }
      }
    },
    [ignoreWhitespace],
  );
  fetchDiffDataRef.current = fetchDiffData;

  useEffect(() => {
    void fetchDiffData();
  }, [fetchDiffData]);

  useEffect(() => {
    return () => {
      activeDiffAbortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (isMobile && diffMode !== 'unified') {
      setDiffMode('unified');
    }
  }, [diffMode, isMobile]);

  // Hydrate UI settings from the server-persisted config so they survive
  // across ports (localStorage is origin-scoped and resets on a new port).
  // Settings the server doesn't know yet are seeded from localStorage.
  useEffect(() => {
    let cancelled = false;

    void fetchClientSettings().then((client) => {
      if (cancelled || !client) {
        return;
      }

      const seed: Record<string, unknown> = {};

      const remoteDiffViewMode = parseDiffViewMode(client.diffViewMode);
      if (remoteDiffViewMode) {
        setDiffMode(remoteDiffViewMode);
      } else {
        const localDiffViewMode = getStoredDiffViewMode();
        if (localDiffViewMode) {
          seed.diffViewMode = localDiffViewMode;
        }
      }

      if (typeof client.sidebarWidth === 'number' && Number.isFinite(client.sidebarWidth)) {
        setSidebarWidth(clampSidebarWidth(client.sidebarWidth));
      } else {
        const localSidebarWidth = getStoredSidebarWidth();
        if (localSidebarWidth !== null) {
          seed.sidebarWidth = localSidebarWidth;
        }
      }

      if (typeof client.sidebarOpen === 'boolean') {
        setIsFileTreeOpen(client.sidebarOpen);
      } else {
        const localSidebarOpen = getStoredSidebarOpen();
        if (localSidebarOpen !== null) {
          seed.sidebarOpen = localSidebarOpen;
        }
      }

      if (Object.keys(seed).length > 0) {
        saveClientSettings(seed);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const skipInitialSidebarWidthSaveRef = useRef(true);
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth));
    } catch {
      // Ignore localStorage errors (e.g. disabled storage).
    }
    // Skip the mount run so simply opening difit doesn't write the config file.
    if (skipInitialSidebarWidthSaveRef.current) {
      skipInitialSidebarWidthSaveRef.current = false;
      return;
    }
    saveClientSettings({ sidebarWidth });
  }, [sidebarWidth]);

  const skipInitialSidebarOpenSaveRef = useRef(true);
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_OPEN_STORAGE_KEY, String(isFileTreeOpen));
    } catch {
      // Ignore localStorage errors (e.g. disabled storage).
    }
    if (skipInitialSidebarOpenSaveRef.current) {
      skipInitialSidebarOpenSaveRef.current = false;
      return;
    }
    saveClientSettings({ sidebarOpen: isFileTreeOpen });
  }, [isFileTreeOpen]);

  // Fetch revision options on mount
  useEffect(() => {
    fetch('/api/revisions')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: RevisionsResponse | null) => {
        setRevisionOptions(data);
        if (
          data?.resolvedBase &&
          normalizeBaseMode(currentRequestedBaseModeRef.current) !== 'merge-base'
        ) {
          setResolvedBaseRevision((prev) => prev || data.resolvedBase || '');
        }
        if (data?.resolvedTarget) {
          setResolvedTargetRevision((prev) => prev || data.resolvedTarget || '');
        }
      })
      .catch(() => setRevisionOptions(null));
  }, []);

  // Handle revision change
  const handleRevisionChange = useCallback(
    async (nextSelection: DiffSelection) => {
      // Skip if no actual change
      if (diffSelectionsEqual(nextSelection, selectedRevision)) return;

      hasUserSelectedRevisionRef.current = true;
      selectedRevisionRef.current = nextSelection;
      setSelectedRevision(nextSelection);
      setLoading(true);
      setError(null);
      await fetchDiffData(nextSelection);
    },
    [fetchDiffData, selectedRevision],
  );

  // Clear comments and viewed files on initial load if requested via CLI flag
  const hasCleanedRef = useRef(false);
  useEffect(() => {
    if (diffData?.clearComments && !hasCleanedRef.current) {
      hasCleanedRef.current = true;
      pendingBootstrapAfterLocalResetRef.current = true;
      clearAllComments({ resetAppliedCommentImportIds: true });
      clearViewedFiles();
      console.log(
        '✅ All existing comments and viewed files cleared as requested via --clean flag',
      );
    }
  }, [diffData?.clearComments, clearAllComments, clearViewedFiles]);

  useEffect(() => {
    if (!commentsContextKey || !hasLoadedComments) {
      return;
    }

    if (bootstrappedCommentsKey === commentsContextKey) {
      return;
    }

    if (bootstrappingCommentsKeyRef.current === commentsContextKey) {
      return;
    }

    const shouldReplaceFromServer = pendingBootstrapAfterLocalResetRef.current;
    pendingBootstrapAfterLocalResetRef.current = false;

    bootstrappingCommentsKeyRef.current = commentsContextKey;
    let cancelled = false;

    const bootstrapComments = async () => {
      try {
        const serverThreads = await fetchServerThreads();
        const nextThreads = shouldReplaceFromServer
          ? serverThreads
          : mergeCommentThreads(serverThreads, threads).threads;
        if (cancelled) {
          return;
        }

        skipNextCommentSyncRef.current = true;
        replaceThreads(nextThreads);

        if (
          !shouldReplaceFromServer &&
          JSON.stringify(serverThreads) !== JSON.stringify(nextThreads)
        ) {
          await syncThreadsToServer(nextThreads);
        }
      } catch (commentsError) {
        if (!cancelled) {
          console.error('Failed to bootstrap comments from server:', commentsError);
        }
      } finally {
        if (!cancelled) {
          setBootstrappedCommentsKey(commentsContextKey);
        }
        if (bootstrappingCommentsKeyRef.current === commentsContextKey) {
          bootstrappingCommentsKeyRef.current = null;
        }
      }
    };

    void bootstrapComments();

    return () => {
      cancelled = true;
      if (bootstrappingCommentsKeyRef.current === commentsContextKey) {
        bootstrappingCommentsKeyRef.current = null;
      }
    };
  }, [
    bootstrappedCommentsKey,
    commentsContextKey,
    fetchServerThreads,
    hasLoadedComments,
    replaceThreads,
    syncThreadsToServer,
    threads,
  ]);

  // Trigger sparkle animation when all files are viewed
  useEffect(() => {
    if (diffData) {
      // Reset the trigger flag when not all files are viewed
      if (viewedFiles.size < diffData.files.length) {
        setHasTriggeredSparkles(false);
      }
      // Show sparkles when all files are viewed and not already triggered
      else if (viewedFiles.size === diffData.files.length && !hasTriggeredSparkles) {
        setShowSparkles(true);
        setHasTriggeredSparkles(true);
        // Hide sparkles after animation completes
        setTimeout(() => {
          setShowSparkles(false);
        }, 1000);
      }
    }
  }, [viewedFiles.size, diffData, hasTriggeredSparkles]);

  // Send comments to server whenever they change and before page unload
  useEffect(() => {
    if (!hasBootstrappedComments) {
      return;
    }

    const data = JSON.stringify({
      threads,
      baseVersion: serverCommentVersionRef.current ?? undefined,
    });
    const commentsApiUrl = getCommentApiUrl('/api/comments');

    // Also handle page unload
    const sendCommentsBeforeUnload = () => {
      // Use sendBeacon for reliable delivery during page unload, including empty states.
      navigator.sendBeacon(commentsApiUrl, data);
    };

    window.addEventListener('beforeunload', sendCommentsBeforeUnload);

    if (skipNextCommentSyncRef.current) {
      skipNextCommentSyncRef.current = false;
      return () => {
        window.removeEventListener('beforeunload', sendCommentsBeforeUnload);
      };
    }

    syncThreadsToServer(threads).catch((syncError) => {
      console.error('Failed to sync comments:', syncError);
    });

    return () => {
      window.removeEventListener('beforeunload', sendCommentsBeforeUnload);
    };
  }, [getCommentApiUrl, hasBootstrappedComments, syncThreadsToServer, threads]);

  // Establish SSE connection for tab close detection
  useEffect(() => {
    // Inside the hub's frame, closing the hub shouldn't stop the review.
    if (window.self !== window.top) return;
    const eventSource = new EventSource(resolveEventSourceUrl('/api/heartbeat'));

    eventSource.onopen = () => {
      console.log('Connected to server heartbeat');
    };

    eventSource.onerror = () => {
      console.log('Server connection lost');
      eventSource.close();
    };

    // Cleanup on unmount
    return () => {
      eventSource.close();
    };
  }, []);

  // Polls whether the agent is still working on the latest "Send to agent".
  useEffect(() => {
    const poll = async () => {
      try {
        const response = await fetch('/api/review-submissions');
        if (!response.ok) return;
        const data = (await response.json()) as ReviewSubmissions;
        setSubmissions(data);
        setIsAgentWorking(data.working === true);
      } catch {
        // The server is gone; the heartbeat already reports that.
      }
    };
    void poll();
    const interval = setInterval(() => void poll(), 2000);
    return () => clearInterval(interval);
  }, []);

  const handleAddComment = useCallback(
    (
      file: string,
      line: LineNumber,
      body: string,
      codeContent?: string,
      side?: DiffSide,
    ): Promise<void> => {
      const askTag = getReviewAskTag(body);
      addThread({
        filePath: file,
        body,
        ...(askTag ? { tags: [askTag] } : {}),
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
      const response = await fetch('/api/review-submissions', { method: 'POST' });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const data = (await response.json().catch(() => null)) as Partial<ReviewSubmissions> | null;
      if (typeof data?.count === 'number') {
        setSubmissions(data as ReviewSubmissions);
        setIsAgentWorking(data.working === true);
      } else {
        setIsAgentWorking(true);
      }
      setIsSentToAgent(true);
      setTimeout(() => setIsSentToAgent(false), 2000);
    } catch (error) {
      console.error('Failed to send comments to the agent:', error);
    }
  };

  // Asks the agent in the chat to hide what the reviewer described, and sends it straight away.
  const handleDescribeNoise = async (description: string) => {
    await handleAddComment(
      GENERAL_THREAD_PATH,
      1,
      `${NOISE_REQUEST_PREFIX} ${description}`,
      undefined,
      'new',
    );
    window.setTimeout(() => void handleSendToAgent(), 50);
  };

  const handleCopyAllComments = async () => {
    try {
      const prompt = generateAllCommentsPrompt({
        requestedBaseCommitish: diffData?.requestedBaseCommitish,
        requestedTargetCommitish: diffData?.requestedTargetCommitish,
        baseMode: normalizeBaseMode(diffData?.requestedBaseMode),
        resolvedBaseCommitish: diffData?.baseCommitish,
        resolvedTargetCommitish: diffData?.targetCommitish,
      });
      await copyTextToClipboard(prompt);
      setIsCopiedAll(true);
      setTimeout(() => setIsCopiedAll(false), 2000);
    } catch (error) {
      console.error('Failed to copy all comments prompt:', error);
    }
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

  // Jumps to a thread from the conversations panel and flashes it, so the eye lands on it.
  const handleSelectConversation = (thread: CommentThread) => {
    // A plan thread opens its page and scrolls to the block.
    const page = (diffData?.widgets ?? [])
      .filter(isPlanWidget)
      .findIndex((plan, index) => planThreadPath(plan, index) === thread.file);
    if (page >= 0) {
      setPlanFocus({ page, line: Array.isArray(thread.line) ? thread.line[0] : thread.line });
      return;
    }
    if (!widgetFilePaths.has(thread.file) && thread.file !== GENERAL_THREAD_PATH)
      setMainView('files');
    handleNavigateToComment(thread);
    window.setTimeout(() => {
      const card = document.getElementById(`comment-thread-${thread.id}`);
      if (!card) return;
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('ring-2', 'ring-github-accent');
      window.setTimeout(() => card.classList.remove('ring-2', 'ring-github-accent'), 1500);
    }, 50);
  };

  const handleOpenInEditor = useCallback(
    async (filePath: string, lineNumber: number) => {
      try {
        const response = await fetch('/api/open-in-editor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filePath,
            line: lineNumber,
            editor: settings.editor,
          }),
        });

        if (!response.ok) {
          const payload: unknown = await response.json().catch(() => null);
          let message = response.statusText;
          if (
            payload &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof (payload as { error?: unknown }).error === 'string'
          ) {
            message = (payload as { error: string }).error;
          }
          console.error('Failed to open file in editor:', message);
        }
      } catch (error) {
        console.error('Failed to open file in editor:', error);
      }
    },
    [settings.editor],
  );

  const handleGlobalClick = (e: React.MouseEvent) => {
    // Clear cursor position
    setCursorPosition(null);

    // Check if clicking on a comment button
    const target = e.target as HTMLElement;
    const isCommentButton = target.closest('[data-comment-button="true"]');
    const isOpenInEditorButton = target.closest('[data-open-in-editor-button="true"]');
    const isShiftRangeClick = e.shiftKey && target.closest('[data-diff-line-row="true"]');

    // Close empty comment forms (unless clicking on a comment button)
    if (!isCommentButton && !isOpenInEditorButton && !isShiftRangeClick) {
      closeEmptyCommentForms(e);
    }
  };

  const closeEmptyCommentForms = (e: React.MouseEvent) => {
    const emptyForms = document.querySelectorAll('form[data-empty="true"]');
    emptyForms.forEach((form) => {
      // Don't close if clicking inside the form itself
      if (!form.contains(e.target as Node)) {
        const cancelButton = form.querySelector<HTMLButtonElement>('[data-comment-cancel="true"]');
        cancelButton?.click();
      }
    });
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

  const activeView = mainView ?? (reviewWidgets.length > 0 ? 'overview' : 'files');
  const openFile = (path: string) => {
    setMainView('files');
    window.requestAnimationFrame(() => scrollFileIntoDiffContainer(path));
  };
  // In a round, files open on the round's own changes.
  const openRoundFile = (path: string) => {
    setRoundTab('changes');
    window.setTimeout(() => scrollFileIntoDiffContainer(path), 50);
  };

  const canOpenInEditor =
    diffData.openInEditorAvailable !== false &&
    settings.editor.id !== 'none' &&
    settings.editor.command.trim() !== '' &&
    settings.editor.argsTemplate.trim() !== '';

  return (
    <WordHighlightProvider>
      <DiagramViewsContext.Provider value={diagramViewIds}>
        <ThreadFooterContext.Provider value={roundFooter}>
          {viewRound === null && latestChanges && <ChangedLines files={latestChanges.files} />}
          <div className="h-screen flex flex-col" onClickCapture={handleGlobalClick}>
            <ReviewBanner repoName={diffData.repoName} branch={diffData.branch} hue={diffData.hue}>
              <RoundSteps
                rounds={rounds}
                step={viewRound}
                onStep={setViewRound}
                reviewKey={commentsContextKey ?? 'review'}
              />
            </ReviewBanner>
            {arrival.arrived !== null &&
              (() => {
                const round = rounds.find((r) => r.n === arrival.arrived);
                if (!round) return null;
                const content = splitRounds(normalizedThreads, rounds).contents.find(
                  (c) => c.round.n === round.n,
                );
                return (
                  <ArrivalCard
                    round={round}
                    comments={(content?.threads.length ?? 0) + (content?.general.length ?? 0)}
                    onOpen={() => setViewRound(round.n)}
                    onDismiss={arrival.dismiss}
                  />
                );
              })()}
            <header
              className={`bg-github-bg-secondary border-b border-github-border flex ${
                isMobile ? 'flex-col' : 'flex-row items-center'
              }`}
            >
              <div
                className={`flex items-center justify-between w-full ${
                  isMobile ? 'px-3 py-2 gap-3' : 'px-4 py-3 gap-4 w-auto'
                } ${!isDragging ? '!transition-all !duration-300 !ease-in-out' : ''}`}
                style={{
                  width: isMobile ? '100%' : isFileTreeOpen ? `${sidebarWidth}px` : 'auto',
                  minWidth: isMobile ? '0px' : isFileTreeOpen ? '200px' : 'auto',
                  maxWidth: isMobile ? 'none' : isFileTreeOpen ? '600px' : 'none',
                }}
              >
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setIsFileTreeOpen(!isFileTreeOpen)}
                    className="p-2 text-github-text-secondary hover:text-github-text-primary hover:bg-github-bg-tertiary rounded transition-colors"
                    title={isFileTreeOpen ? 'Collapse file tree' : 'Expand file tree'}
                    aria-expanded={isFileTreeOpen}
                    aria-controls="file-tree-panel"
                    aria-label="Toggle file tree panel"
                  >
                    {isFileTreeOpen ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
                  </button>
                  <button
                    onClick={() => setIsSettingsOpen(true)}
                    className="p-2 text-github-text-secondary hover:text-github-text-primary hover:bg-github-bg-tertiary rounded transition-colors"
                    title="Settings"
                  >
                    <Settings size={18} />
                  </button>
                </div>
              </div>
              {!isMobile && (
                <div
                  className={`border-r border-github-border ${!isDragging ? '!transition-all !duration-300 !ease-in-out' : ''}`}
                  style={{
                    width: isFileTreeOpen ? '4px' : '0px',
                    height: 'calc(100% - 16px)',
                    margin: '8px 0',
                    transform: 'translateX(-2px)',
                  }}
                />
              )}
              <div
                className={`flex-1 flex flex-wrap items-center justify-between ${
                  isMobile ? 'px-3 pb-2 gap-3' : 'px-4 py-3 gap-4'
                }`}
              >
                <div className={`flex flex-wrap items-center ${isMobile ? 'gap-2' : 'gap-3'}`}>
                  {!isMobile && (
                    <div className="flex bg-github-bg-tertiary border border-github-border rounded-md p-1">
                      <button
                        onClick={() => handleDiffModeChange('split')}
                        className={`px-3 py-1.5 text-xs font-medium rounded transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${
                          diffMode === 'split'
                            ? 'bg-github-bg-primary text-github-text-primary shadow-sm'
                            : 'text-github-text-secondary hover:text-github-text-primary'
                        }`}
                      >
                        <Columns size={14} />
                        Split
                      </button>
                      <button
                        onClick={() => handleDiffModeChange('unified')}
                        className={`px-3 py-1.5 text-xs font-medium rounded transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${
                          diffMode === 'unified'
                            ? 'bg-github-bg-primary text-github-text-primary shadow-sm'
                            : 'text-github-text-secondary hover:text-github-text-primary'
                        }`}
                      >
                        <AlignLeft size={14} />
                        Unified
                      </button>
                    </div>
                  )}
                  <NoiseFilterButton
                    noise={noise}
                    ignoreWhitespace={ignoreWhitespace}
                    onIgnoreWhitespaceChange={setIgnoreWhitespace}
                    onDescribe={(description) => void handleDescribeNoise(description)}
                  />
                  {/* File Watch Reload Button */}
                  <ReloadButton
                    shouldReload={shouldReload}
                    isReloading={watchState.isReloading}
                    onReload={reload}
                    changeType={watchState.lastChangeType}
                    compact={isMobile}
                  />
                </div>
                <div
                  className={`flex flex-wrap items-center text-sm text-github-text-secondary ${
                    isMobile ? 'gap-3' : 'gap-4'
                  }`}
                >
                  {planWidgets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPlanFocus({ page: 0 })}
                      title="Open the plan"
                      className="flex items-center gap-1.5 rounded-md border border-github-accent bg-github-accent/10 px-2.5 py-1.5 text-xs font-semibold text-github-accent hover:bg-github-accent/20"
                    >
                      <FileText size={14} />
                      View plan
                    </button>
                  )}
                  {!isMobile && <CommitPanel />}
                  {!isMobile && threads.length > 0 && (
                    <CommentsDropdown
                      commentsCount={threads.length}
                      isSent={isSentToAgent}
                      onSend={() => void handleSendToAgent()}
                      isCopiedAll={isCopiedAll}
                      onCopyAll={handleCopyAllComments}
                      onDeleteAll={clearAllComments}
                      onViewAll={() => setIsCommentsListOpen(true)}
                    />
                  )}
                  {settings.showViewedProgress && (
                    <div className="flex flex-col gap-1 items-center">
                      <div className="text-xs relative">
                        {viewedFiles.size === diffData.files.length
                          ? 'All diffs difit-ed!'
                          : `${viewedFiles.size} / ${diffData.files.length} files viewed`}
                        <SparkleAnimation isActive={showSparkles} />
                      </div>
                      <div
                        className="relative h-2 bg-github-bg-tertiary rounded-full overflow-hidden"
                        style={{
                          width: '90px',
                          border: '1px solid var(--color-github-border)',
                        }}
                      >
                        <div
                          className="absolute top-0 right-0 h-full transition-all duration-300 ease-out"
                          style={{
                            width: `${((diffData.files.length - viewedFiles.size) / diffData.files.length) * 100}%`,
                            backgroundColor: (() => {
                              const remainingPercent =
                                ((diffData.files.length - viewedFiles.size) /
                                  diffData.files.length) *
                                100;
                              if (remainingPercent > 50) return 'var(--color-github-accent)'; // green
                              if (remainingPercent > 20) return 'var(--color-github-warning)'; // yellow
                              return 'var(--color-github-danger)'; // red
                            })(),
                          }}
                        />
                      </div>
                    </div>
                  )}
                  {revisionOptions ? (
                    <DiffQuickMenu
                      options={revisionOptions}
                      selection={selectedRevision}
                      resolvedBaseRevision={resolvedBaseRevision}
                      resolvedTargetRevision={resolvedTargetRevision}
                      onSelectDiff={(selection) => void handleRevisionChange(selection)}
                      onOpenAdvanced={() => setIsRevisionModalOpen(true)}
                      compact={!isDesktop}
                    />
                  ) : (
                    <span className="text-xs">
                      Reviewing:{' '}
                      <code className="bg-github-bg-tertiary px-1.5 py-0.5 rounded text-xs text-github-text-primary">
                        {diffData.commit.includes('...') ? (
                          <>
                            <span className="text-github-text-secondary font-medium">
                              {diffData.commit.split('...')[0]}...
                            </span>
                            <span className="font-medium">{diffData.commit.split('...')[1]}</span>
                          </>
                        ) : (
                          diffData.commit
                        )}
                      </code>
                    </span>
                  )}
                  {!isMobile && (
                    <button
                      type="button"
                      onClick={() => toggleConversations(!isConversationsOpen)}
                      aria-expanded={isConversationsOpen}
                      aria-label="Toggle conversations panel"
                      title={isConversationsOpen ? 'Hide conversations' : 'Show conversations'}
                      className="relative rounded p-2 text-github-text-secondary transition-colors hover:bg-github-bg-tertiary hover:text-github-text-primary"
                    >
                      {isConversationsOpen ? (
                        <PanelRightClose size={18} />
                      ) : (
                        <PanelRight size={18} />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </header>
            {revisionOptions && (
              <RevisionDetailModal
                key={isRevisionModalOpen ? getDiffSelectionKey(selectedRevision) : 'closed'}
                isOpen={isRevisionModalOpen}
                onClose={() => setIsRevisionModalOpen(false)}
                options={revisionOptions}
                selection={selectedRevision}
                resolvedBaseRevision={resolvedBaseRevision}
                resolvedTargetRevision={resolvedTargetRevision}
                onApply={(selection) => void handleRevisionChange(selection)}
              />
            )}

            {isMobile && isFileTreeOpen && (
              <button
                type="button"
                aria-label="Close file tree"
                className="fixed inset-0 bg-black/40 z-30"
                onClick={() => setIsFileTreeOpen(false)}
              />
            )}

            <div className="flex flex-1 overflow-hidden relative">
              <div
                className={`relative overflow-hidden ${!isDragging ? '!transition-all !duration-300 !ease-in-out' : ''}`}
                style={{
                  width:
                    isMobile || viewRound !== null
                      ? '0px'
                      : isFileTreeOpen
                        ? `${sidebarWidth}px`
                        : '0px',
                }}
              >
                <aside
                  id="file-tree-panel"
                  className={`bg-github-bg-secondary overflow-y-auto flex flex-col ${
                    isMobile
                      ? 'fixed inset-y-0 right-0 z-40 w-[min(85vw,360px)] border-l border-github-border transition-transform duration-300 ease-out'
                      : 'relative border-r border-github-border'
                  }`}
                  style={{
                    width: isMobile ? 'min(85vw, 360px)' : `${sidebarWidth}px`,
                    minWidth: isMobile ? '0px' : '200px',
                    maxWidth: isMobile ? 'none' : '600px',
                    height: '100%',
                    transform: isMobile
                      ? isFileTreeOpen
                        ? 'translateX(0)'
                        : 'translateX(100%)'
                      : undefined,
                  }}
                >
                  <div className="flex-1 overflow-y-auto">
                    <FileList
                      files={viewRound !== null ? (roundFiles ?? []) : diffData.files}
                      onScrollToFile={viewRound !== null ? openRoundFile : openFile}
                      onFileSelected={isMobile ? handleMobileFileSelected : undefined}
                      comments={normalizedThreads}
                      reviewedFiles={viewedFiles}
                      onToggleReviewed={toggleFileReviewed}
                      onToggleFolderReviewed={toggleFolderReviewed}
                      selectedFileIndex={cursor?.fileIndex ?? null}
                    />
                  </div>
                  {!isMobile && (
                    <div className="p-4 border-t border-github-border flex justify-between items-center">
                      <button
                        onClick={() => setIsHelpOpen(true)}
                        className="flex items-center gap-1.5 text-github-text-secondary hover:text-github-text-primary transition-colors"
                        title="Keyboard shortcuts (Shift+?)"
                      >
                        <Keyboard size={16} />
                        <span className="text-sm">Shortcuts</span>
                      </button>
                    </div>
                  )}
                </aside>
              </div>

              {!isMobile && viewRound === null && (
                <div
                  className={`bg-github-border hover:bg-github-text-muted cursor-col-resize ${!isDragging ? '!transition-all !duration-300 !ease-in-out' : ''}`}
                  style={{
                    width: isFileTreeOpen ? '4px' : '0px',
                  }}
                  onMouseDown={handleMouseDown}
                  title="Drag to resize file list"
                />
              )}

              <div className="flex min-w-0 flex-1 flex-col">
                {viewRound !== null && (
                  <RoundTabs tab={roundTab} onChange={setRoundTab} fileCount={roundFiles?.length} />
                )}
                {viewRound !== null && roundTab === 'summary' && (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <RoundSummary
                      n={viewRound}
                      threads={normalizedThreads}
                      rounds={rounds}
                      histories={threadHistories}
                      latestChanges={latestChanges}
                      changesBetween={changesBetween}
                      diagramSource={lensWidget?.source}
                      alsoChanged={alsoChanged}
                      onShowChange={(thread) => {
                        setRoundTab('changes');
                        window.setTimeout(() => {
                          document
                            .getElementById(`comment-thread-${thread.id}`)
                            ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                        }, 300);
                      }}
                    />
                  </div>
                )}
                {viewRound === null && reviewWidgets.length > 0 && (
                  <MainTabs
                    view={activeView}
                    onChange={setMainView}
                    overviewCount={reviewWidgets.length}
                    fileCount={diffData.files.length}
                  />
                )}
                {viewRound === null && activeView === 'overview' && (
                  <div className="min-h-0 flex-1">
                    <ReviewOverview
                      page
                      widgets={reviewWidgets}
                      files={diffData.files}
                      onOpenFile={openFile}
                      comments={widgetComments}
                    />
                  </div>
                )}
                <main
                  ref={diffScrollContainerRef}
                  className={`flex-1 overflow-y-auto ${(viewRound !== null ? roundTab !== 'changes' : activeView === 'overview') ? 'hidden' : ''} ${showMobileCommentsBar ? 'pb-16' : ''}`}
                >
                  {viewRound !== null ? (
                    roundFiles === null ? (
                      <p className="px-4 text-sm text-github-text-muted">Reading the round…</p>
                    ) : roundFiles.length === 0 ? (
                      <p className="px-4 text-sm text-github-text-muted">
                        No code changed in this round.
                      </p>
                    ) : (
                      roundFiles.map((file, fileIndex) => {
                        const isLatest = viewRound === rounds.at(-1)?.n;
                        return (
                          <div
                            key={`round-${file.path}`}
                            id={getFileElementId(file.path)}
                            data-file-path={file.path}
                            className="mb-6"
                          >
                            <DiffViewer
                              file={file}
                              threads={roundThreads.get(file.path) ?? EMPTY_COMMENT_THREADS}
                              showAuthorBadges={showAuthorBadges}
                              diffMode={diffMode}
                              reviewedFiles={viewedFiles}
                              isChangedSinceViewed={false}
                              onToggleReviewed={handleViewedButtonToggle}
                              collapsedFiles={collapsedFiles}
                              onToggleCollapsed={toggleFileCollapsed}
                              onToggleAllCollapsed={toggleAllFilesCollapsed}
                              // A closed round's lines are as they were then, so new comments go on the latest.
                              onAddComment={isLatest ? handleAddComment : async () => {}}
                              onRemoveThread={removeThread}
                              onReplyToThread={handleReplyToThread}
                              onRemoveMessage={removeMessage}
                              onUpdateMessage={updateMessage}
                              syntaxTheme={settings.syntaxTheme}
                              baseCommitish={diffData.baseCommitish}
                              targetCommitish={diffData.targetCommitish}
                              cursor={null}
                              isFocused={false}
                              fileIndex={fileIndex}
                              onLineClick={() => {}}
                              commentTrigger={null}
                              onCommentTriggerHandled={handleCommentTriggerHandled}
                              mergedChunks={asMergedChunks(file)}
                              expandLines={expandLines}
                              expandAllBetweenChunks={expandAllBetweenChunks}
                              prefetchFileContent={prefetchFileContent}
                              isExpandLoading={isExpandLoading}
                              diffVersion={diffDataVersion}
                            />
                          </div>
                        );
                      })
                    )
                  ) : (
                    diffData.files.map((file, fileIndex) => {
                      const fileThreads = threadsByFile.get(file.path) ?? EMPTY_COMMENT_THREADS;
                      const mergedChunks =
                        getMergedChunksForVersion(mergedChunksState, diffDataVersion, file.path) ??
                        EMPTY_MERGED_CHUNKS;
                      const isRendered = renderedFilePaths.has(file.path);
                      return (
                        <div
                          key={file.path}
                          id={getFileElementId(file.path)}
                          data-file-path={file.path}
                          data-rendered={isRendered ? 'true' : 'false'}
                          ref={(node) => registerLazyFileContainer(file.path, node)}
                          className="mb-6"
                          onMouseEnter={() => {
                            hoveredFileIndexRef.current = fileIndex;
                          }}
                          onMouseLeave={() => {
                            if (hoveredFileIndexRef.current === fileIndex) {
                              hoveredFileIndexRef.current = null;
                            }
                          }}
                        >
                          {isRendered ? (
                            <DiffViewer
                              file={file}
                              threads={fileThreads}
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
                              onOpenInEditor={canOpenInEditor ? handleOpenInEditor : undefined}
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
                              mergedChunks={mergedChunks}
                              expandLines={expandLines}
                              expandAllBetweenChunks={expandAllBetweenChunks}
                              prefetchFileContent={prefetchFileContent}
                              isExpandLoading={isExpandLoading}
                              diffVersion={diffDataVersion}
                            />
                          ) : (
                            <div className="bg-github-bg-secondary border border-github-border rounded-md px-4 py-3">
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-xs uppercase tracking-wide text-github-text-muted">
                                    Deferred Rendering
                                  </div>
                                  <div className="text-sm font-mono text-github-text-primary truncate">
                                    {file.path}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => ensureFileRendered(file.path)}
                                  className="px-3 py-1.5 text-xs rounded border border-github-border text-github-text-secondary hover:text-github-text-primary hover:bg-github-bg-tertiary"
                                >
                                  Load now
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </main>
              </div>

              {!isMobile && lensWidget && activeView !== 'overview' && (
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
              {/* A round is its own page: no file tree, no comments panel. */}
              {!isMobile && viewRound === null && (
                <ConversationsPanel
                  isOpen={isConversationsOpen}
                  agentWorking={isAgentWorking}
                  agentListening={submissions?.agentListening === true}
                  onSendToAgent={() => void handleSendToAgent()}
                  threads={viewRound !== null ? roundPanelThreads : sortedConversationThreads}
                  onSelect={handleSelectConversation}
                  comments={widgetComments}
                />
              )}
            </div>

            {showMobileCommentsBar && (
              <div className="fixed bottom-0 left-0 right-0 z-20 bg-github-bg-secondary border-t border-github-border px-4 py-2 flex justify-end">
                <CommentsDropdown
                  commentsCount={threads.length}
                  isSent={isSentToAgent}
                  onSend={() => void handleSendToAgent()}
                  isCopiedAll={isCopiedAll}
                  onCopyAll={handleCopyAllComments}
                  onDeleteAll={clearAllComments}
                  onViewAll={() => setIsCommentsListOpen(true)}
                  direction="up"
                  compact
                />
              </div>
            )}

            {isSettingsOpen && (
              <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                settings={settings}
                onSettingsChange={updateSettings}
              />
            )}

            <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

            {planFocus && (
              <PlanModal
                plans={planWidgets}
                focus={planFocus}
                comments={widgetComments}
                onClose={() => setPlanFocus(null)}
                actions={
                  threads.length > 0 && (
                    <CommentsDropdown
                      commentsCount={threads.length}
                      isSent={isSentToAgent}
                      onSend={() => void handleSendToAgent()}
                      isCopiedAll={isCopiedAll}
                      onCopyAll={handleCopyAllComments}
                      onDeleteAll={clearAllComments}
                      onViewAll={() => setIsCommentsListOpen(true)}
                    />
                  )
                }
              />
            )}

            <CommentsListModal
              isOpen={isCommentsListOpen}
              onClose={() => setIsCommentsListOpen(false)}
              onNavigate={handleNavigateToComment}
              comments={normalizedThreads}
              showAuthorBadges={showAuthorBadges}
              onRemoveThread={removeThread}
              onReplyToThread={handleReplyToThread}
              onRemoveMessage={removeMessage}
              onUpdateMessage={updateMessage}
              syntaxTheme={settings.syntaxTheme}
            />
          </div>
        </ThreadFooterContext.Provider>
      </DiagramViewsContext.Provider>
    </WordHighlightProvider>
  );
}

export default App;

/** Shows the Overview and Files changed tabs above the review. */
function MainTabs({
  view,
  onChange,
  overviewCount,
  fileCount,
}: {
  view: 'overview' | 'files';
  onChange: (view: 'overview' | 'files') => void;
  overviewCount: number;
  fileCount: number;
}) {
  const tab = (id: 'overview' | 'files', label: string, count: number, Icon: typeof Shapes) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === id}
      onClick={() => onChange(id)}
      className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors ${
        view === id
          ? 'border-github-accent font-semibold text-github-text-primary'
          : 'border-transparent text-github-text-secondary hover:text-github-text-primary'
      }`}
    >
      <Icon size={16} className={view === id ? 'text-github-accent' : ''} />
      {label}
      <span className="rounded-full bg-github-bg-tertiary px-2 text-xs font-normal text-github-text-secondary">
        {count}
      </span>
    </button>
  );
  return (
    <div
      role="tablist"
      aria-label="Review"
      className="flex shrink-0 items-end gap-1 border-b border-github-border bg-github-bg-primary px-4 pt-1"
    >
      {tab('overview', 'Overview', overviewCount, Shapes)}
      {tab('files', 'Files changed', fileCount, FileCode)}
    </div>
  );
}

/** A round's own tabs: its summary, and its changes alone. */
function RoundTabs({
  tab,
  onChange,
  fileCount,
}: {
  tab: 'summary' | 'changes';
  onChange: (tab: 'summary' | 'changes') => void;
  fileCount: number | undefined;
}) {
  const item = (id: 'summary' | 'changes', label: string, Icon: typeof Shapes) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => onChange(id)}
      className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors ${
        tab === id
          ? 'border-github-accent font-semibold text-github-text-primary'
          : 'border-transparent text-github-text-secondary hover:text-github-text-primary'
      }`}
    >
      <Icon size={16} className={tab === id ? 'text-github-accent' : ''} />
      {label}
      {id === 'changes' && fileCount !== undefined && (
        <span className="rounded-full bg-github-bg-tertiary px-2 text-xs font-normal text-github-text-secondary">
          {fileCount}
        </span>
      )}
    </button>
  );
  return (
    <div
      role="tablist"
      aria-label="Round"
      className="flex shrink-0 items-end gap-1 border-b border-github-border bg-github-bg-primary px-4 pt-1"
    >
      {item('summary', 'Summary', Shapes)}
      {item('changes', 'Changes in this round', FileCode)}
    </div>
  );
}

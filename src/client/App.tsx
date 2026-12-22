import { Settings, Keyboard, Shapes, FileText, FileCode, FileDiff } from 'lucide-react';
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  lazy,
  Suspense,
  type ReactNode,
} from 'react';

import {
  type DiffCommentThread,
  type DiffResponse,
  type DiffSelection,
  type DiffViewMode,
  type DiffSide,
  type LineNumber,
  type CommentThread,
} from '../types/diff';
import type { LookSpot } from '../types/look';
import { DEFAULT_DIFF_VIEW_MODE, normalizeDiffViewMode } from '../utils/diffMode';
import { GENERAL_THREAD_PATH, isPlanThreadPath } from '../utils/commentFormatting';
import { mergeCommentThreads } from '../utils/commentImports';
import { getAgentState, type ReviewSubmissions } from '../utils/agentStatus';
import { buildComment, isOpenLook } from '../utils/looks';
import { createDiffSelection, getDiffSelectionKey } from '../utils/diffSelection';

import { ChangedLines } from './components/Rounds';
import { ArrivalCard, RoundSteps, useArrival, useRoundStep } from './components/RoundSteps';
import { CommentThreadCard, ThreadFooterContext } from './components/CommentThreadCard';
import { RoundAsks } from './components/RoundAsks';
import { ThreadChangesFooter, viewIdsOf } from './components/RoundParts';
import { DiagramViewsContext } from './components/CommentBodyRenderer';
import { LookPane, type LookPaneProps } from './components/LookPane';
import { LookContext } from './contexts/LookContext';
import { MobileReview } from './mobile/MobileReview';
import { useLooks } from './hooks/useLooks';
import {
  splitRounds,
  useAlsoChanged,
  useRounds,
  useThreadHistories,
  type FileChange,
} from './hooks/useRounds';
import { DesktopWholeChange, type WholeChangeProps } from './components/DesktopWholeChange';
import { DiffViewer } from './components/DiffViewer';
import { FileList } from './components/FileList';
import { HelpModal } from './components/HelpModal';
import { NoiseFilterButton } from './components/NoiseFilterButton';
import { ReviewBanner } from './components/ReviewBanner';
import { addressedComments, askPlace } from './utils/askReview';
import { agentNotes } from './utils/threadTurn';
import { SendBar } from './components/SendBar';
import { SettingsModal } from './components/SettingsModal';
import { WordHighlightProvider } from './contexts/WordHighlightContext';
import { useAppearanceSettings } from './hooks/useAppearanceSettings';
import { useNoiseFilter } from './hooks/useNoiseFilter';
import { useDiffComments } from './hooks/useDiffComments';
import { useCodeView } from './hooks/useCodeView';
import { useExpandedLines, type MergedChunk } from './hooks/useExpandedLines';
import { useFileWatch } from './hooks/useFileWatch';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useLazyDiffRendering } from './hooks/useLazyDiffRendering';
import { useViewedFiles } from './hooks/useViewedFiles';
import { useWholeFiles } from './hooks/useWholeFiles';
import { useViewport } from './hooks/useViewport';
import { fetchClientSettings, saveClientSettings } from './services/userSettings';
import { hasMultipleCommentAuthors } from './utils/commentAuthors';
import { getNewMessageIds, isUnsent } from './utils/commentFreshness';
import { findCommentPosition } from './utils/navigation/positionHelpers';
import { resolveEventSourceUrl } from './utils/eventSourceUrl';
import {
  EMPTY_MERGED_CHUNKS_STATE,
  buildMergedChunksState,
  expansionFor,
  getMergedChunksForVersion,
} from './utils/mergedChunks';
import { wholeFileUnavailableReason } from './utils/fileView';
import { buildFileLineIndex, isThreadOutdated } from './utils/outdatedComments';
import { isPlanWidget, PlanModal, planThreadPath, type PlanFocus } from './widgets/PlanModal';
import { ReviewOverview, type WidgetComments } from './widgets/ReviewOverview';
import { NOISE_REQUEST_PREFIX } from '../utils/reviewProtocol';

// The lens brings LikeC4, so it loads only when a review has a diagram linked to its code.
const CodeLens = lazy(() => import('./widgets/CodeLens'));

const EMPTY_COMMENT_THREADS: CommentThread[] = [];
const NO_CHANGES: FileChange[] = [];
const EMPTY_MERGED_CHUNKS: MergedChunk[] = [];
const DIFF_VIEW_MODE_STORAGE_KEY = 'difit.diffViewMode';
const NO_DIAGRAMS: ReadonlySet<string> = new Set();
const SIDEBAR_WIDTH_STORAGE_KEY = 'difit.sidebarWidth';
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

function App() {
  const [rawDiffData, setDiffData] = useState<DiffResponse | null>(null);
  const noise = useNoiseFilter(rawDiffData);
  const diffData = noise.diff;
  const [diffDataVersion, setDiffDataVersion] = useState(0);
  const [diffMode, setDiffMode] = useState<DiffViewMode>(getInitialDiffViewMode);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<ReviewSubmissions | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(getInitialSidebarWidth);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [planFocus, setPlanFocus] = useState<PlanFocus | null>(null);
  // The whole change opens on its code, where comments go. Diagrams are a tab away.
  const [mainView, setMainView] = useState<'overview' | 'files'>('files');
  // The ask a round should open on, when you come from the list of what's going out.
  const [askFocus, setAskFocus] = useState<string | null>(null);
  const clearAskFocus = useCallback(() => setAskFocus(null), []);
  const [commitChanges, setCommitChanges] = useState(0);
  const [lookChanges, setLookChanges] = useState(0);
  // The spot design mode is on, and its conversation once there is one.
  const [lookAt, setLookAt] = useState<(LookSpot & { id?: string }) | null>(null);
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(new Set());
  const collapsedInitializedRef = useRef(false);
  const diffScrollContainerRef = useRef<HTMLElement | null>(null);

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
    diffData?.commit, // Using commit as currentCommitHash
    undefined, // branchToHash map - could be populated from server data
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
      if (!commentSessionQueryString) {
        return path;
      }
      return `${path}?${commentSessionQueryString}`;
    },
    [commentSessionQueryString],
  );
  // Each send is a round; what the agent changed after the latest one is marked in the diff.
  const { rounds, latestChanges } = useRounds(
    getCommentApiUrl,
    submissions?.count,
    diffDataVersion,
    threads,
  );
  const { looks, ask: askLook, settle, drop } = useLooks(getCommentApiUrl, lookChanges);
  const openLooks = useMemo(() => {
    const threadIds = new Set(threads.map((thread) => thread.id));
    return looks.filter((look) => isOpenLook(look, threadIds));
  }, [looks, threads]);
  const openLook = useCallback(
    (spot: LookSpot, question?: string) => {
      // Looking again at the same code goes back to its conversation.
      const known = openLooks.find(
        (look) => look.file === spot.file && look.start <= spot.end && look.end >= spot.start,
      );
      setLookAt(known ?? spot);
      if (!question) return;
      void askLook({ ...spot, id: known?.id, body: question }).then((look) => {
        if (look) setLookAt((at) => (at ? look : at));
      });
    },
    [askLook, openLooks],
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
  const alsoChanged = useAlsoChanged(getCommentApiUrl, viewRound, diffDataVersion);
  // A round takes over the page: no file tree, no comments panel, no diff-only controls.
  const inRound = viewRound !== null;
  const roundFooter = useCallback(
    (thread: CommentThread) =>
      // Nothing can have happened to a comment that hasn't gone out.
      thread.isUnsent && thread.messages.length === 1 ? null : (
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
  const commentSyncRef = useRef(Promise.resolve());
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

  // File view: a file shown whole takes the place of its diff chunks, so rendering, keyboard
  // navigation and comments all work on the same lines.
  const codeView = useCodeView(rawDiffData?.view);
  const { viewOf, toggleFile } = codeView;
  const { wholeFiles, loadWholeFile } = useWholeFiles({
    baseCommitish: diffData?.baseCommitish,
    targetCommitish: diffData?.targetCommitish,
    diffIdentity: diffDataVersion,
  });
  const targetCommitishForWholeFiles = diffData?.targetCommitish;
  const wantsWholeFile = useCallback(
    (file: DiffResponse['files'][number]) =>
      viewOf(file.path) === 'file' &&
      wholeFileUnavailableReason(file, targetCommitishForWholeFiles) === undefined,
    [viewOf, targetCommitishForWholeFiles],
  );
  const wholeChunksOf = useCallback(
    (file: DiffResponse['files'][number]): MergedChunk[] | undefined => {
      if (!wantsWholeFile(file)) return undefined;
      const wholeFile = wholeFiles.get(file.path);
      return wholeFile?.status === 'ready' ? [wholeFile.chunk] : undefined;
    },
    [wantsWholeFile, wholeFiles],
  );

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
      buildMergedChunksState(
        diffDataVersion,
        renderedFilePaths,
        filesByPath,
        (file) => wholeChunksOf(file) ?? getMergedChunksRef.current(file),
      ),
    );
  }, [diffData, diffDataVersion, filesByPath, renderedFilePaths, lastUpdatedAt, wholeChunksOf]);

  // Read a whole file only once it is rendered and open, as the diff itself renders lazily.
  useEffect(() => {
    renderedFilePaths.forEach((path) => {
      const file = filesByPath.get(path);
      if (file && !collapsedFiles.has(path) && wantsWholeFile(file)) {
        loadWholeFile(file);
      }
    });
  }, [renderedFilePaths, filesByPath, collapsedFiles, wantsWholeFile, loadWholeFile]);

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
          // Removed lines say where they were, never a line number that's now other code.
          wasAt:
            pinned?.removedIn === undefined
              ? undefined
              : askPlace(thread.filePath, pinned, pinned.removedIn).text,
          messages: thread.messages,
          category: thread.category,
          tags: thread.tags,
        };
      }),
    [threads, threadHistories, fileLineIndexByPath, widgetFilePaths, submissions?.lastSubmittedAt],
  );
  const showAuthorBadges = useMemo(
    () => hasMultipleCommentAuthors(normalizedThreads.flatMap((thread) => thread.messages)),
    [normalizedThreads],
  );
  const split = useMemo(() => splitRounds(normalizedThreads, rounds), [normalizedThreads, rounds]);
  const wholeChangeNotes = useMemo(() => agentNotes(normalizedThreads), [normalizedThreads]);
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

  // A comment that has been dealt with leaves only its bar in the gutter, which opens it. In a
  // deleted file there's no line to put the bar on.
  const addressed = useMemo(
    () =>
      addressedComments(split, threadHistories).filter(({ part }) => {
        const file = filesByPath.get(part.thread.file);
        return file !== undefined && file.status !== 'deleted';
      }),
    [split, threadHistories, filesByPath],
  );
  const { cardThreads, cardsByFile } = useMemo(() => {
    const done = new Set(addressed.map(({ part }) => part.thread.id));
    const hasCard = (thread: CommentThread) => !done.has(thread.id);
    return {
      cardThreads: normalizedThreads.filter(hasCard),
      cardsByFile: new Map(
        [...threadsByFile].map(([path, fileThreads]) => [path, fileThreads.filter(hasCard)]),
      ),
    };
  }, [normalizedThreads, threadsByFile, addressed]);

  // A comment written in a round's whole file can be on a line the diff leaves out: open it up,
  // so every comment shows on its code here too.
  const revealedRef = useRef(new Set<string>());
  useEffect(() => {
    for (const [path, fileThreads] of threadsByFile) {
      const file = filesByPath.get(path);
      const chunks = getMergedChunksForVersion(mergedChunksState, diffDataVersion, path);
      if (!file || !chunks) continue;
      for (const thread of fileThreads) {
        if (thread.side === 'old') continue;
        const line = Array.isArray(thread.line) ? thread.line[1] : thread.line;
        const key = `${diffDataVersion}:${path}:${line}`;
        if (revealedRef.current.has(key)) continue;
        const expansion = expansionFor(chunks, line);
        if (!expansion) continue;
        revealedRef.current.add(key);
        void expandLines(file, expansion.chunkIndex, expansion.direction, expansion.count);
      }
    }
  }, [threadsByFile, filesByPath, mergedChunksState, diffDataVersion, expandLines]);

  // State to trigger comment creation from keyboard
  const [commentTrigger, setCommentTrigger] = useState<{
    fileIndex: number;
    chunkIndex: number;
    lineIndex: number;
  } | null>(null);
  // The latest threads, so a send right after a new message includes it.
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const fetchDiffDataRef = useRef<(() => Promise<void>) | null>(null);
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
  const { shouldReload, reload } = useFileWatch(
    handleWatchReload,
    handleCommentsChanged,
    noise.reload,
    () => setCommitChanges((count) => count + 1),
    () => setLookChanges((count) => count + 1),
  );

  // The page always shows the branch as it is now. Only a comment being written holds it back.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!shouldReload) return;
    const tryReload = () => {
      if (!document.querySelector('form[data-empty="false"]')) reloadRef.current();
    };
    const timer = setInterval(tryReload, 1000);
    tryReload();
    return () => clearInterval(timer);
  }, [shouldReload]);

  // Track which file the mouse is over so `v` works without a cursor
  const hoveredFileIndexRef = useRef<number | null>(null);
  const getHoveredFileIndex = useCallback(() => hoveredFileIndexRef.current, []);

  const toggleWholeFile = useCallback(
    (path: string) => {
      const file = filesByPath.get(path);
      if (file && !wholeFileUnavailableReason(file, targetCommitishForWholeFiles)) toggleFile(path);
    },
    [filesByPath, targetCommitishForWholeFiles, toggleFile],
  );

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

  const fetchDiffData = useCallback(async () => {
    const requestId = diffRequestIdRef.current + 1;
    diffRequestIdRef.current = requestId;
    activeDiffAbortControllerRef.current?.abort();
    const controller = new AbortController();
    activeDiffAbortControllerRef.current = controller;
    try {
      const params = new URLSearchParams({
        ignoreWhitespace: String(ignoreWhitespace),
      });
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
  }, [ignoreWhitespace]);
  fetchDiffDataRef.current = fetchDiffData;

  useEffect(() => {
    void fetchDiffData();
  }, [fetchDiffData]);

  useEffect(() => {
    return () => {
      activeDiffAbortControllerRef.current?.abort();
    };
  }, []);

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

    // One at a time, each on the version the last one made: overlapping writes look like someone
    // else's, and get merged, which would bring back a comment just deleted.
    commentSyncRef.current = commentSyncRef.current
      .then(() => syncThreadsToServer(threads))
      .catch((syncError) => {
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
      const response = await fetch('/api/review-submissions', { method: 'POST' });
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
    // The file may still be rendering, so look for the card a few times.
    const flash = (tries: number) => {
      const card = document.getElementById(`comment-thread-${thread.id}`);
      if (!card) {
        if (tries > 0) window.setTimeout(() => flash(tries - 1), 100);
        return;
      }
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('ring-2', 'ring-github-accent');
      window.setTimeout(() => card.classList.remove('ring-2', 'ring-github-accent'), 1500);
    };
    window.setTimeout(() => flash(15), 50);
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

  const activeLook = lookAt?.id ? openLooks.find((look) => look.id === lookAt.id) : undefined;
  const changedPaths = new Set(filesByPath.keys());

  const lookProps: LookPaneProps | null = lookAt && {
    spot: lookAt,
    look: activeLook,
    agent: submissions ? getAgentState(submissions) : 'away',
    changedFiles: changedPaths,
    version: diffDataVersion,
    syntaxTheme: settings.syntaxTheme,
    onAsk: async (body, viewing) => {
      const { file, start, end } = lookAt;
      const look = await askLook({
        file,
        start,
        end,
        id: activeLook?.id,
        body,
        viewing,
      });
      if (look) setLookAt((now) => (now ? look : now));
      return look !== null;
    },
    onBuild: (answerId, note) => {
      if (!activeLook) return;
      const { id, file, start, end } = activeLook;
      const thread = addThread({
        filePath: file,
        body: buildComment(activeLook, answerId, note),
        side: 'new',
        line: start === end ? start : { start, end },
      });
      void settle(id, thread.id);
      setLookAt(null);
    },
    onDrop: () => {
      if (activeLook) void drop(activeLook.id);
      setLookAt(null);
    },
    onClose: () => setLookAt(null),
  };

  const wholeChange: WholeChangeProps = {
    files: diffData.files,
    renderedFiles: renderedFilePaths,
    registerFile: registerLazyFileContainer,
    chunksOf: ({ path }) =>
      getMergedChunksForVersion(mergedChunksState, diffDataVersion, path) ?? EMPTY_MERGED_CHUNKS,
    collapsedFiles,
    onToggleCollapsed: toggleFileCollapsed,
    onExpand: (file, chunkIndex) => void expandLines(file, chunkIndex, 'up'),
  };

  const latestRound = rounds.at(-1);
  const openInRound = (n: number, item: string) => {
    setAskFocus(item);
    setViewRound(n);
  };

  const canOpenInEditor =
    diffData.openInEditorAvailable !== false &&
    settings.editor.id !== 'none' &&
    settings.editor.command.trim() !== '' &&
    settings.editor.argsTemplate.trim() !== '';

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
                  <div
                    className={`relative overflow-hidden ${!isDragging ? '!transition-all !duration-300 !ease-in-out' : ''}`}
                    style={{
                      width: inRound ? '0px' : `${sidebarWidth}px`,
                    }}
                  >
                    <aside
                      id="file-tree-panel"
                      className="relative flex flex-col overflow-y-auto border-r border-github-border bg-github-bg-secondary"
                      style={{
                        width: `${sidebarWidth}px`,
                        minWidth: '200px',
                        maxWidth: '600px',
                        height: '100%',
                      }}
                    >
                      <div className="flex-1 overflow-y-auto">
                        <FileList
                          files={diffData.files}
                          onScrollToFile={openFile}
                          comments={cardThreads}
                          reviewedFiles={viewedFiles}
                          onToggleReviewed={toggleFileReviewed}
                          onToggleFolderReviewed={toggleFolderReviewed}
                          selectedFileIndex={cursor?.fileIndex ?? null}
                        />
                      </div>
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
                    </aside>
                  </div>

                  {viewRound === null && (
                    <div
                      className={`bg-github-border hover:bg-github-text-muted cursor-col-resize ${!isDragging ? '!transition-all !duration-300 !ease-in-out' : ''}`}
                      style={{ width: '4px' }}
                      onMouseDown={handleMouseDown}
                      title="Drag to resize file list"
                    />
                  )}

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
                          page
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
                          mergedChunks={wholeChange.chunksOf(file)}
                          expandLines={expandLines}
                          expandAllBetweenChunks={expandAllBetweenChunks}
                          prefetchFileContent={prefetchFileContent}
                          isExpandLoading={isExpandLoading}
                          diffVersion={diffDataVersion}
                          wantsWholeFile={viewOf(file.path) === 'file'}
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
                    onDiffModeChange={handleDiffModeChange}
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

/** Names what's below: the changed files, or the review's diagrams when it has some. */
function MainTabs({
  view,
  onChange,
  overviewCount,
  fileCount,
  children,
}: {
  view: 'overview' | 'files';
  onChange: (view: 'overview' | 'files') => void;
  overviewCount: number;
  fileCount: number;
  children?: ReactNode;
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
    <div className="flex shrink-0 items-center gap-3 border-b border-github-border bg-github-bg-primary px-4 pt-1">
      <div role="tablist" aria-label="Review" className="flex items-end gap-1">
        {tab('files', 'Files changed', fileCount, FileCode)}
        {overviewCount > 0 && tab('overview', 'Diagrams', overviewCount, Shapes)}
      </div>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Shows every file as a diff or whole; a file's own header can switch it alone. */
function CodeViewTabs({
  view,
  onChange,
}: {
  view: 'diff' | 'file';
  onChange: (view: 'diff' | 'file') => void;
}) {
  const option = (id: 'diff' | 'file', label: string, Icon: typeof FileDiff, title: string) => (
    <button
      type="button"
      aria-pressed={view === id}
      onClick={() => onChange(id)}
      title={title}
      className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
        view === id
          ? 'bg-github-bg-tertiary text-github-text-primary'
          : 'text-github-text-secondary hover:text-github-text-primary'
      }`}
    >
      <Icon size={14} />
      {label}
    </button>
  );
  return (
    <div
      role="group"
      aria-label="Show files as"
      className="mb-1 flex items-center gap-0.5 rounded-md border border-github-border p-0.5"
    >
      {option('diff', 'Diff', FileDiff, 'Show every file as a diff')}
      {option('file', 'File', FileText, 'Show every file whole, with comments on any line')}
    </div>
  );
}

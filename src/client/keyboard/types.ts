import type { DiffFile, DiffSide, DiffViewMode, LineNumber } from '../../types/diff';

export interface CursorPosition {
  fileIndex: number;
  chunkIndex: number;
  lineIndex: number;
  side: 'left' | 'right';
}

export type NavigationFilter = (position: CursorPosition, files: DiffFile[]) => boolean;

export interface NavigationResult {
  position: CursorPosition | null;
  scrollTarget: string | null;
}

export interface CommentNavigationItem {
  file: string;
  line: LineNumber;
  side?: DiffSide;
}

export interface UseKeyboardNavigationProps {
  files: DiffFile[];
  comments: CommentNavigationItem[];
  viewMode?: DiffViewMode;
  reviewedFiles: Set<string>;
  onToggleReviewed: (filePath: string) => void;
  onToggleWholeFile?: (filePath: string) => void;
  onCreateComment?: () => void;
  onLook?: (file: string, line: number) => void;
  onRefresh?: () => void;
  getHoveredFileIndex?: () => number | null;
  enabled?: boolean;
  isShowingFiles?: boolean;
  bracketsStepFiles?: boolean;
}

export interface UseKeyboardNavigationReturn {
  cursor: CursorPosition | null;
  isHelpOpen: boolean;
  setIsHelpOpen: (open: boolean) => void;
  setCursorPosition: (position: CursorPosition | null) => void;
  rememberFilePosition: (fileIndex: number) => void;
}

export type ViewMode = DiffViewMode;

export type NavigationDirection = 'next' | 'prev';

export const SCROLL_CONSTANTS = {
  VIEWPORT_OFFSET_RATIO: 1 / 3,
} as const;

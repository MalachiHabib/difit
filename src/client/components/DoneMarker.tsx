import { useSyncExternalStore } from 'react';

import type { CommentThread } from '../../types/diff';
import { isSettled } from '../../utils/threadState';
import { useCommentStyle } from '../contexts/CommentStyleContext';

const openedIds = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Opens a done thread in the diff. */
export function openDoneThread(threadId: string) {
  openedIds.add(threadId);
  emit();
}

/** Opens the given done threads, or closes them if any is open. */
function toggleDoneThreads(threadIds: string[]) {
  const anyOpen = threadIds.some((id) => openedIds.has(id));
  threadIds.forEach((id) => (anyOpen ? openedIds.delete(id) : openedIds.add(id)));
  emit();
}

/** Gets which threads on a line are done, and which of those the diff hides. */
export function useDoneThreads() {
  const style = useCommentStyle();
  useSyncExternalStore(subscribe, () => version);
  const isDone = (thread: CommentThread) => isSettled(thread, style);
  return {
    isHidden: (thread: CommentThread) => isDone(thread) && !openedIds.has(thread.id),
    doneOn: (threads: CommentThread[]) => threads.filter(isDone),
  };
}

/** Marks a line number that has done threads, and shows or hides them on click. If there are none, shows nothing. */
export function DoneMarker({ threads }: { threads: CommentThread[] }) {
  if (threads.length === 0) return null;
  const ids = threads.map((thread) => thread.id);
  const isOpen = ids.some((id) => openedIds.has(id));
  const label = `${threads.length} done ${threads.length === 1 ? 'comment' : 'comments'}`;

  return (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-violet-500/15" />
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          toggleDoneThreads(ids);
        }}
        onMouseDown={(event) => event.stopPropagation()}
        aria-pressed={isOpen}
        aria-label={isOpen ? `Hide ${label}` : `Show ${label}`}
        title={isOpen ? `Hide ${label}` : `Show ${label}`}
        className="absolute left-0.5 top-1/2 z-[1] flex h-3.5 w-3.5 -translate-y-1/2 items-center justify-center rounded-full hover:bg-violet-500/25"
      >
        <span
          className={`h-2 w-2 rounded-full border-2 border-violet-500 ${isOpen ? 'bg-transparent' : 'bg-violet-500'}`}
        />
      </button>
    </>
  );
}

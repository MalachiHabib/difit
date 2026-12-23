import { useCallback, useEffect, useRef, useState } from 'react';

import type { CodeView } from '../../types/diff';
import { isCodeView } from '../../utils/codeView';
import { fetchClientSettings, saveClientSettings } from '../services/userSettings';

const CODE_VIEW_STORAGE_KEY = 'reins.codeView';

const getStoredCodeView = (): CodeView | null => {
  try {
    const stored = window.localStorage.getItem(CODE_VIEW_STORAGE_KEY);
    return isCodeView(stored) ? stored : null;
  } catch {
    return null;
  }
};

interface UseCodeViewResult {
  /** The view every file opens in. */
  view: CodeView;
  /** Sets the view for every file, drops per-file choices and remembers it. */
  setView: (view: CodeView) => void;
  /** The view one file shows: its own choice, else the view for every file. */
  viewOf: (path: string) => CodeView;
  /** Switches one file between diff and whole file, for this page only. */
  toggleFile: (path: string) => void;
}

/**
 * Whether files show as a diff or whole. The choice for every file is remembered like the diff
 * layout (localStorage, then the server's user settings); `--view` overrides it for one review
 * without changing what is remembered. One file can differ until the page reloads.
 */
export function useCodeView(launchView: CodeView | undefined): UseCodeViewResult {
  const [view, setViewState] = useState<CodeView>(() => getStoredCodeView() ?? 'diff');
  const [fileViews, setFileViews] = useState<ReadonlyMap<string, CodeView>>(new Map());
  const launchAppliedRef = useRef(false);

  useEffect(() => {
    if (!launchView || launchAppliedRef.current) return;
    launchAppliedRef.current = true;
    setViewState(launchView);
  }, [launchView]);

  useEffect(() => {
    let cancelled = false;
    void fetchClientSettings().then((client) => {
      if (cancelled || !client || launchAppliedRef.current) return;
      if (isCodeView(client.codeView)) {
        setViewState(client.codeView);
      } else {
        const local = getStoredCodeView();
        if (local) saveClientSettings({ codeView: local });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setView = useCallback((next: CodeView) => {
    setViewState(next);
    setFileViews(new Map());
    try {
      window.localStorage.setItem(CODE_VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore localStorage errors (e.g. disabled storage).
    }
    saveClientSettings({ codeView: next });
  }, []);

  const viewOf = useCallback((path: string) => fileViews.get(path) ?? view, [fileViews, view]);

  const toggleFile = useCallback(
    (path: string) => {
      setFileViews((current) => {
        const next = new Map(current);
        const flipped: CodeView = (current.get(path) ?? view) === 'file' ? 'diff' : 'file';
        if (flipped === view) next.delete(path);
        else next.set(path, flipped);
        return next;
      });
    },
    [view],
  );

  return { view, setView, viewOf, toggleFile };
}

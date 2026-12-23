import { useCallback, useEffect, useRef, useState } from 'react';

import type { CodeView } from '../../types/diff';
import { isCodeView } from '../../utils/codeView';
import { saveClientSettings, useFirstClientSettings } from '../settings/userSettings';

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
  view: CodeView;
  setView: (view: CodeView) => void;
  viewOf: (path: string) => CodeView;
  toggleFile: (path: string) => void;
}

export function useCodeView(launchView: CodeView | undefined): UseCodeViewResult {
  const [view, setViewState] = useState<CodeView>(() => getStoredCodeView() ?? 'diff');
  const [fileViews, setFileViews] = useState<ReadonlyMap<string, CodeView>>(new Map());
  const launchAppliedRef = useRef(false);

  useEffect(() => {
    if (!launchView || launchAppliedRef.current) return;
    launchAppliedRef.current = true;
    setViewState(launchView);
  }, [launchView]);

  useFirstClientSettings((client) => {
    if (launchAppliedRef.current) return;
    if (isCodeView(client.codeView)) {
      setViewState(client.codeView);
    } else {
      const local = getStoredCodeView();
      if (local) saveClientSettings({ codeView: local });
    }
  });

  const setView = useCallback((next: CodeView) => {
    setViewState(next);
    setFileViews(new Map());
    try {
      window.localStorage.setItem(CODE_VIEW_STORAGE_KEY, next);
    } catch {}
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

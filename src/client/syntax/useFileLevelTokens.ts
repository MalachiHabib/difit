import { useQuery } from '@tanstack/react-query';
import { normalizeTokens, type Token } from 'prism-react-renderer';
import { useEffect, useMemo, useState } from 'react';

import { type DiffFile } from '../../types/diff';
import { getPrismLanguageFromFilename } from './languageDetection';
import { loadPrismLanguage } from './languageLoader';
import Prism from './prism';
import { fileTextQuery } from '../api/fileService';
import { useReviewAddress } from '../page/ReviewAddressContext';

type LineTokensGetter = (lineNumber: number) => Token[] | null;

export interface FileLevelTokens {
  getOldTokens: LineTokensGetter | null;
  getNewTokens: LineTokensGetter | null;
}

const EMPTY: FileLevelTokens = { getOldTokens: null, getNewTokens: null };

// Whole-file tokenization is skipped for larger files so we don't pay the cost
// of highlighting the entire blob; these fall back to per-line highlighting.
const MAX_WHOLE_FILE_LINES = 2000;

function tokenizeContent(content: string, language: string): Token[][] | null {
  if (content.split('\n').length > MAX_WHOLE_FILE_LINES) return null;
  const grammar = Prism.languages[language];
  if (!grammar) return null;
  try {
    const raw = Prism.tokenize(content, grammar);
    return normalizeTokens(raw);
  } catch {
    return null;
  }
}

interface UseFileLevelTokensParams {
  file: DiffFile;
  enabled: boolean;
  baseCommitish?: string;
  targetCommitish?: string;
  reloadKey?: string | number;
}

export function useFileLevelTokens({
  file,
  enabled,
  baseCommitish,
  targetCommitish,
  reloadKey,
}: UseFileLevelTokensParams): FileLevelTokens {
  const review = useReviewAddress();
  const language = useMemo(() => getPrismLanguageFromFilename(file.path), [file.path]);
  const isStdinDiff = baseCommitish === 'stdin' || targetCommitish === 'stdin';

  const [grammarReady, setGrammarReady] = useState<boolean>(
    () => !enabled || !!Prism.languages[language],
  );

  useEffect(() => {
    if (!enabled) return;
    if (Prism.languages[language]) {
      setGrammarReady(true);
      return;
    }
    let cancelled = false;
    loadPrismLanguage(language)
      .then(() => {
        if (!cancelled) setGrammarReady(true);
      })
      .catch(() => {
        if (!cancelled) setGrammarReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, language]);

  // Without a file's text each line is highlighted on its own, so a failure needs no words.
  const canRead = enabled && !isStdinDiff;
  const { data: oldContent } = useQuery({
    ...fileTextQuery(review, file.oldPath || file.path, baseCommitish ?? '', reloadKey),
    enabled: canRead && file.status !== 'added' && !!baseCommitish,
    meta: { isQuiet: true },
  });
  const { data: newContent } = useQuery({
    ...fileTextQuery(review, file.path, targetCommitish ?? '', reloadKey),
    enabled: canRead && file.status !== 'deleted' && !!targetCommitish,
    meta: { isQuiet: true },
  });

  const oldTokens = useMemo<Token[][] | null>(() => {
    if (!enabled || !grammarReady || oldContent == null) return null;
    return tokenizeContent(oldContent, language);
  }, [enabled, grammarReady, oldContent, language]);

  const newTokens = useMemo<Token[][] | null>(() => {
    if (!enabled || !grammarReady || newContent == null) return null;
    return tokenizeContent(newContent, language);
  }, [enabled, grammarReady, newContent, language]);

  return useMemo<FileLevelTokens>(() => {
    if (!enabled) return EMPTY;
    const getOldTokens: LineTokensGetter | null = oldTokens
      ? (lineNumber: number) => oldTokens[lineNumber - 1] ?? null
      : null;
    const getNewTokens: LineTokensGetter | null = newTokens
      ? (lineNumber: number) => newTokens[lineNumber - 1] ?? null
      : null;
    return { getOldTokens, getNewTokens };
  }, [enabled, oldTokens, newTokens]);
}

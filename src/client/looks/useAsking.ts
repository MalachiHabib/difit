import { useState, type KeyboardEvent } from 'react';

export type Asking = ReturnType<typeof useAsking>;

export function useAsking(onAsk: (body: string) => Promise<boolean>, initialText = '') {
  const [text, setDraft] = useState(initialText);
  const [hasFailed, setHasFailed] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [hasTriedEscape, setHasTriedEscape] = useState(false);
  const hasDraft = text.trim() !== '';
  const canAsk = hasDraft && !isAsking;

  const setText = (value: string) => {
    setDraft(value);
    setHasTriedEscape(false);
  };

  const ask = async () => {
    if (!canAsk) return;
    setIsAsking(true);
    const isSent = await onAsk(text.trim());
    setIsAsking(false);
    setHasFailed(!isSent);
    if (isSent) setText('');
  };

  const askOnEnter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask();
  };

  const closeUnlessDrafting = (close: () => void) => {
    if (hasDraft) setHasTriedEscape(true);
    else close();
  };

  return {
    text,
    setText,
    hasFailed,
    canAsk,
    isDraftKept: hasTriedEscape && hasDraft,
    ask,
    askOnEnter,
    closeUnlessDrafting,
  };
}

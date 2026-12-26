import { ArrowLeft, Hammer, Send, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { LookPlace } from '../../git/lookAround';
import type { Look, LookSpot } from '../../review/model';
import type { AgentState } from '../../review/agentStatus';
import { isWaiting } from '../../review/looks';
import { LookContext, type OpenLook } from './LookContext';
import type { LookView } from '../api/lookService';
import { useLookView } from './useLookView';

import { AskCode } from '../rounds/AskCode';
import { codeChunk } from '../comments/CodeSnippet';
import { CommentBodyRenderer } from '../comments/CommentBodyRenderer';
import type { AppearanceSettings } from '../settings/appearanceSettings';

export type LookPaneProps = {
  spot: LookSpot;
  look: Look | undefined;
  agent: AgentState;
  changedFiles: ReadonlySet<string>;
  version: number;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  onAsk: (body: string, viewing?: string) => Promise<boolean>;
  onBuild: (answerId: string, note: string) => void;
  onDrop: () => void;
  onClose: () => void;
};

const shortName = (file: string) => file.split('/').at(-1) ?? file;

const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, textarea, select') !== null;

export function LookPane(props: LookPaneProps) {
  const { spot, look, onClose } = props;
  const [trail, setTrail] = useState<LookPlace[]>([]);
  const at = trail.at(-1);
  const loaded = useLookView(
    at?.file ?? spot.file,
    at?.line ?? spot.start,
    at ? undefined : look?.name,
    props.version,
  );
  const view = loaded?.view;
  const code = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState('');
  const [hasTriedEscape, setHasTriedEscape] = useState(false);
  const hasDraft = draft.trim() !== '';

  const walk = useCallback((place: LookPlace) => {
    setTrail((walked) => [...walked, place]);
    code.current?.scrollTo({ top: 0 });
  }, []);
  const walkTo = useCallback<OpenLook>(
    ({ file, start }) => walk({ file, line: start, name: shortName(file) }),
    [walk],
  );
  const back = () => setTrail(trail.slice(0, -1));

  const keyRef = useRef({ back, onClose, hasTrail: false, hasDraft });
  keyRef.current = { back, onClose, hasTrail: trail.length > 0, hasDraft };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (keyRef.current.hasDraft) setHasTriedEscape(true);
        else keyRef.current.onClose();
        return;
      }
      if (isTyping(event.target)) return;
      if (event.key === 'Backspace' && keyRef.current.hasTrail) keyRef.current.back();
      const isControl = event.target instanceof Element && event.target.closest('button, a');
      if (!isControl) event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const title = view?.name ?? shortName(at?.file ?? spot.file);
  return (
    <LookContext.Provider value={walkTo}>
      <section
        role="dialog"
        aria-label="Look closer"
        className="absolute inset-0 z-40 flex flex-col bg-github-bg-primary"
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-github-border bg-github-bg-secondary px-4 py-2">
          {trail.length > 0 && (
            <button
              type="button"
              onClick={back}
              aria-label="Back"
              className="rounded p-1.5 text-github-text-secondary hover:bg-github-bg-tertiary hover:text-github-text-primary"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm font-semibold text-github-text-primary">
              {title}
            </p>
            <p className="truncate font-mono text-[11px] text-github-text-muted">
              {view ? `${view.file}:${view.start}-${view.end}` : (at?.file ?? spot.file)}
            </p>
          </div>
          {look && (
            <button
              type="button"
              onClick={props.onDrop}
              title="Drop this conversation"
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-github-text-muted hover:text-github-danger"
            >
              <Trash2 size={13} /> Drop
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-md border border-github-border bg-github-bg-primary px-2.5 py-1.5 text-xs text-github-text-secondary hover:text-github-text-primary"
          >
            <X size={13} /> Close
            <kbd className="font-mono text-[10px] text-github-text-muted">Esc</kbd>
          </button>
        </header>
        <div className="flex min-h-0 flex-1">
          <div ref={code} className={`min-h-0 min-w-0 flex-[3] overflow-y-auto px-4 py-4 `}>
            {loaded && !view && (
              <p className="text-sm text-github-text-muted">reins couldn't read this code.</p>
            )}
            {view && (
              <Surroundings
                view={view}
                mark={at ? undefined : spot}
                changedFiles={props.changedFiles}
                syntaxTheme={props.syntaxTheme}
                onWalk={walk}
              />
            )}
          </div>
          <Conversation
            look={look}
            agent={props.agent}
            text={draft}
            onText={(text) => {
              setDraft(text);
              setHasTriedEscape(false);
            }}
            isDraftKept={hasTriedEscape && hasDraft}
            syntaxTheme={props.syntaxTheme}
            onAsk={(body) =>
              props.onAsk(
                body,
                at && view
                  ? `${view.file}:${view.start}-${view.end}${view.name ? ` ${view.name}` : ''}`
                  : undefined,
              )
            }
            onBuild={props.onBuild}
          />
        </div>
      </section>
    </LookContext.Provider>
  );
}

function Surroundings({
  view,
  mark,
  changedFiles,
  syntaxTheme,
  onWalk,
}: {
  view: LookView;
  mark: LookSpot | undefined;
  changedFiles: ReadonlySet<string>;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  onWalk: (place: LookPlace) => void;
}) {
  const boxes = (label: string, places: LookPlace[]) => (
    <div role="group" aria-label={label} className="flex flex-wrap justify-center gap-2">
      {places.map((place) => {
        const isChanged = changedFiles.has(place.file);
        return (
          <button
            key={`${place.file}:${place.line}`}
            type="button"
            onClick={() => onWalk(place)}
            title={`${place.file}:${place.line}${isChanged ? ' · in this change' : ''}`}
            className={`max-w-full rounded-md border bg-github-bg-secondary px-3 py-1.5 text-left font-mono hover:border-[#a371f7] ${
              isChanged ? 'border-github-accent/60' : 'border-github-border'
            }`}
          >
            <span className="block truncate text-[12.5px] text-github-text-primary">
              {place.name}
            </span>
            <span className="block truncate text-[10.5px] text-github-text-muted">
              {place.name === shortName(place.file)
                ? `line ${place.line}`
                : place.file === view.file
                  ? 'this file'
                  : shortName(place.file)}
            </span>
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="mx-auto max-w-[900px]">
      {view.usedBy.length > 0 && (
        <>
          {boxes('Used by', view.usedBy)}
          <Arrow />
        </>
      )}
      <div className="max-h-[60vh] overflow-y-auto rounded-lg ring-1 ring-[#a371f7]/50">
        <AskCode
          chunks={[codeChunk(view.code.split('\n'), view.start)]}
          file={view.file}
          syntaxTheme={syntaxTheme}
          mark={mark}
        />
      </div>
      {view.uses.length > 0 && (
        <>
          <Arrow />
          {boxes('Uses', view.uses)}
        </>
      )}
    </div>
  );
}

const Arrow = () => (
  <svg width="12" height="26" viewBox="0 0 12 26" aria-hidden className="mx-auto my-1 block">
    <path
      d="M6 0v23M2 19l4 4 4-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="text-github-text-muted"
    />
  </svg>
);

const WAITING: Record<AgentState, string> = {
  working: 'The agent is busy. It answers as soon as it can.',
  listening: 'Asked.',
  away: 'No agent is connected yet; it will get your question when one joins.',
};

function Conversation({
  look,
  agent,
  text,
  onText,
  isDraftKept,
  syntaxTheme,
  onAsk,
  onBuild,
}: {
  look: Look | undefined;
  agent: AgentState;
  text: string;
  onText: (text: string) => void;
  isDraftKept: boolean;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  onAsk: (body: string) => Promise<boolean>;
  onBuild: (answerId: string, note: string) => void;
}) {
  const [hasFailed, setHasFailed] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const messages = look?.messages ?? [];
  const last = useRef<HTMLLIElement>(null);
  const count = messages.length;
  useEffect(() => {
    if (count > 0) last.current?.scrollIntoView({ block: 'start' });
  }, [count]);

  const ask = async () => {
    if (!text.trim() || isAsking) return;
    setIsAsking(true);
    const isSent = await onAsk(text.trim());
    setIsAsking(false);
    setHasFailed(!isSent);
    if (isSent) onText('');
  };
  const answer = messages.at(-1)?.from === 'agent' ? messages.at(-1) : undefined;

  return (
    <div
      className={`flex min-h-0 min-w-0 flex-[2] flex-col border-l border-github-border bg-github-bg-secondary `}
    >
      {messages.length === 0 && (
        <div className="shrink-0 space-y-1 px-3 pt-3 text-sm text-github-text-secondary">
          <p className="font-semibold text-github-text-primary">
            Chat with the agent about this code.
          </p>
          <p>
            Your question goes out now, not with the next round. Nothing changes unless you press
            Build this.
          </p>
          {agent === 'away' && <p>{WAITING.away}</p>}
        </div>
      )}
      {messages.length > 0 && (
        <ol className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {messages.map((message, index) => (
            <li
              key={message.id}
              ref={index === messages.length - 1 ? last : undefined}
              className={
                message.from === 'reviewer'
                  ? 'ml-8 rounded-lg bg-github-bg-tertiary px-3 py-2'
                  : 'min-w-0'
              }
            >
              <CommentBodyRenderer body={message.body} syntaxTheme={syntaxTheme} />
            </li>
          ))}
          {look && isWaiting(look) && (
            <li role="status" className="text-xs text-github-text-muted">
              {WAITING[agent]}
            </li>
          )}
        </ol>
      )}
      <form
        data-empty={!text.trim()}
        className={`shrink-0 space-y-2 p-3 ${messages.length > 0 ? 'border-t border-github-border' : ''}`}
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <textarea
          aria-label="Ask about this code"
          value={text}
          rows={messages.length > 0 ? 2 : 4}
          autoFocus={window.matchMedia('(pointer: fine)').matches}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void ask();
          }}
          placeholder={
            messages.length > 0 ? 'Ask more, or say what to change' : 'Ask about this code'
          }
          className="w-full resize-y rounded border border-github-border bg-github-bg-primary px-3 py-2 text-sm leading-6 text-github-text-primary focus:border-[#a371f7] focus:outline-none"
        />
        {isDraftKept && (
          <p role="status" className="text-xs text-github-text-secondary">
            Your question isn't sent yet. Press Ask to send it, or Close to discard it.
          </p>
        )}
        {hasFailed && (
          <p role="alert" className="text-xs text-github-danger">
            Your question didn't go out. Try again.
          </p>
        )}
        <div className="flex justify-end gap-2">
          {answer && (
            <button
              type="button"
              onClick={() => onBuild(answer.id, text)}
              title="Adds it to your next round"
              className="flex items-center gap-1.5 rounded-md border border-github-accent px-3 py-1.5 text-sm font-semibold text-github-accent hover:bg-github-accent/10"
            >
              <Hammer size={14} /> Build this
            </button>
          )}
          <button
            type="submit"
            disabled={!text.trim() || isAsking}
            className="flex items-center gap-1.5 rounded-md bg-[#8957e5] px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:bg-github-bg-tertiary disabled:text-github-text-muted"
          >
            <Send size={14} /> Ask
          </button>
        </div>
      </form>
    </div>
  );
}

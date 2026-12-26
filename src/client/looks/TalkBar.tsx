import { ArrowUp, Hammer, Network, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { centered, FloatingWindow } from '../shared/FloatingWindow';
import { answerOf, LookMessages } from './LookMessages';
import type { LookPaneProps } from './LookPane';
import { useAsking } from './useAsking';

const WIDTH = 640;
const MAX_HEIGHT = 480;
const SEND_BAR_CLEARANCE = 64;

const aboveSendBar = () => {
  const rect = centered(WIDTH, MAX_HEIGHT);
  return { ...rect, y: window.innerHeight - SEND_BAR_CLEARANCE - rect.h };
};

type Props = Pick<
  LookPaneProps,
  'spot' | 'look' | 'agent' | 'syntaxTheme' | 'onAsk' | 'onBuild' | 'onDrop' | 'onClose'
> & {
  opened: number;
  onLookAround: (text: string) => void;
};

export function TalkBar({ spot, look, onAsk, onBuild, onDrop, onClose, ...props }: Props) {
  const { opened, onLookAround, agent, syntaxTheme } = props;
  const asking = useAsking((body) => onAsk(body));
  const { text, setText, hasFailed, canAsk, isDraftKept, ask, askOnEnter } = asking;
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => input.current?.focus(), [opened]);

  const answer = answerOf(look);
  const lines = spot.start === spot.end ? spot.start : `${spot.start}-${spot.end}`;
  const headerButton =
    'flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-github-text-secondary hover:bg-github-bg-tertiary';

  return (
    <div
      data-own-keys
      onKeyDown={(event) => {
        if (event.key === 'Escape') asking.closeUnlessDrafting(onClose);
      }}
    >
      <FloatingWindow
        label="Talk to the agent"
        title={
          <span title={spot.file} className="truncate font-mono text-[#a371f7]">
            {spot.file.split('/').at(-1)}:{lines}
          </span>
        }
        actions={
          <>
            {look && (
              <button
                type="button"
                onClick={onDrop}
                title="Drop this conversation"
                className={`${headerButton} hover:text-github-danger`}
              >
                <Trash2 size={13} /> Drop
              </button>
            )}
            <button
              type="button"
              onClick={() => onLookAround(text)}
              title="See what uses this code and what it uses"
              className={`${headerButton} hover:text-github-text-primary`}
            >
              <Network size={13} /> Look around
            </button>
          </>
        }
        initial={aboveSendBar()}
        fit="up"
        onClose={onClose}
      >
        <LookMessages look={look} agent={agent} syntaxTheme={syntaxTheme} />
        <form
          data-empty={!text.trim()}
          className="mt-auto shrink-0 p-2"
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          {isDraftKept && (
            <p role="status" className="px-2 pb-1.5 text-xs text-github-text-secondary">
              Your message isn't sent yet. Press Enter to send it, or close the bar to discard it.
            </p>
          )}
          {hasFailed && (
            <p role="alert" className="px-2 pb-1.5 text-xs text-github-danger">
              Your message didn't go out. Try again.
            </p>
          )}
          <div className="flex items-end gap-2 rounded-lg border border-github-border bg-github-bg-secondary p-1.5 focus-within:border-[#a371f7]">
            <textarea
              ref={input}
              aria-label="Message the agent"
              value={text}
              rows={1}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={askOnEnter}
              placeholder={look ? 'Ask more, or say what to change' : 'Ask about this line'}
              className="field-sizing-content max-h-40 min-h-8 min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-sm leading-6 text-github-text-primary focus:outline-none"
            />
            {answer && (
              <button
                type="button"
                onClick={() => onBuild(answer.id, text)}
                title="Adds it to your next round"
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-github-accent px-2.5 text-xs font-semibold text-github-accent hover:bg-github-accent/10"
              >
                <Hammer size={14} /> Build this
              </button>
            )}
            <button
              type="submit"
              aria-label="Send to the agent"
              title="Send to the agent (Enter)"
              disabled={!canAsk}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#8957e5] text-white hover:opacity-90 disabled:bg-github-bg-tertiary disabled:text-github-text-muted"
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </form>
      </FloatingWindow>
    </div>
  );
}

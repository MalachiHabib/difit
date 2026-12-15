import { Copy, Eraser, ChevronDown, Check, List, Send } from 'lucide-react';
import { useState, useRef } from 'react';

import { useClickOutside } from '../hooks/useClickOutside';

interface CommentsDropdownProps {
  commentsCount: number;
  isSent: boolean;
  isAgentWorking?: boolean;
  /** Name the agent gave for itself, like "pi" or "claude". */
  agentName?: string;
  onSend: () => void;
  isCopiedAll: boolean;
  onCopyAll: () => void;
  onDeleteAll: () => void;
  onViewAll?: () => void;
  direction?: 'down' | 'up';
  compact?: boolean;
}

const MENU_ITEM =
  'w-full text-left px-3 py-2 text-xs flex items-center gap-2 text-github-text-primary hover:bg-github-bg-tertiary transition-colors';
const ACTION_BUTTON =
  'text-xs py-1.5 transition-all flex items-center bg-github-accent text-white border border-github-accent hover:bg-github-accent/85';

/**
 * Shows the "Send to agent" action for review comments, with copy, list and cleanup in a menu.
 * If the agent is working on a send, shows a pulsing "Agent working" status beside it.
 */
export function CommentsDropdown({
  commentsCount,
  isSent,
  isAgentWorking = false,
  agentName,
  onSend,
  isCopiedAll,
  onCopyAll,
  onDeleteAll,
  onViewAll,
  direction = 'down',
  compact = false,
}: CommentsDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isUp = direction === 'up';

  useClickOutside(dropdownRef, () => setIsOpen(false));

  const closeAfter = (action?: () => void) => () => {
    action?.();
    setIsOpen(false);
  };

  const sendLabel = isSent ? 'Sent to agent' : compact ? 'Send' : 'Send to agent';

  return (
    <div className="flex items-center gap-3">
      {isAgentWorking && (
        <span
          role="status"
          className="flex items-center gap-1.5 whitespace-nowrap text-xs text-github-text-secondary"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-github-accent" />
          {agentName ? `${agentName} working` : compact ? 'Working' : 'Agent working'}
        </span>
      )}
      <div className="relative" ref={dropdownRef}>
        <div className="flex">
          <button
            onClick={onSend}
            className={`${ACTION_BUTTON} px-3 pr-2 gap-1.5 rounded-l font-medium ${
              compact ? 'whitespace-normal' : 'whitespace-nowrap'
            }`}
            title={`Send ${commentsCount} comments to the agent watching this review`}
          >
            {isSent ? <Check size={12} /> : <Send size={12} />}
            {sendLabel}
          </button>
          <button
            onClick={() => setIsOpen(!isOpen)}
            className={`${ACTION_BUTTON} px-2 rounded-r border-l-white/30`}
            title="More options"
          >
            <ChevronDown
              size={12}
              className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {isOpen && (
          <div
            className={`absolute left-0 right-0 bg-github-bg-primary border border-github-border z-50 pb-px ${
              isUp ? 'bottom-full rounded-t' : 'top-full rounded-b'
            }`}
            style={{
              borderTop: isUp ? undefined : 'none',
              borderBottom: isUp ? 'none' : undefined,
            }}
          >
            <button onClick={onCopyAll} className={MENU_ITEM}>
              {isCopiedAll ? <Check size={12} /> : <Copy size={12} />}
              {isCopiedAll ? 'Copied All!' : 'Copy All Prompt'}
            </button>
            {onViewAll && (
              <button
                onClick={closeAfter(onViewAll)}
                className={MENU_ITEM}
                disabled={commentsCount === 0}
              >
                <List size={12} />
                View All Comments
              </button>
            )}
            <button onClick={closeAfter(onDeleteAll)} className={MENU_ITEM}>
              <Eraser size={12} />
              Cleanup All Prompt
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

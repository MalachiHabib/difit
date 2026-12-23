import { Fragment, useEffect } from 'react';
import { useHotkeys, useHotkeysContext } from 'react-hotkeys-hook';

import { centered, FloatingWindow } from './FloatingWindow';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Shortcut = {
  /** The key, or keys that each do the same. */
  keys: string[];
  /** The keys are pressed together. */
  isCombo?: boolean;
  does: string;
  /** Long enough to wrap, so it keeps clear of the keys. */
  isLong?: boolean;
};

const SHORTCUTS: { title: string; shortcuts: Shortcut[] }[] = [
  {
    title: 'Line Navigation',
    shortcuts: [
      { keys: ['j', '↓'], does: 'Next line' },
      { keys: ['k', '↑'], does: 'Previous line' },
    ],
  },
  {
    title: 'File Navigation',
    shortcuts: [
      { keys: [']'], does: 'Next file' },
      { keys: ['['], does: 'Previous file' },
      { keys: ['Shift', '['], isCombo: true, does: 'Jump to first file' },
      { keys: ['Shift', ']'], isCombo: true, does: 'Jump to last file' },
    ],
  },
  {
    title: 'Chunk Navigation',
    shortcuts: [
      { keys: ['n'], does: 'Next change chunk (added/deleted lines)' },
      { keys: ['p'], does: 'Previous change chunk (added/deleted lines)' },
    ],
  },
  {
    title: 'Comment Navigation',
    shortcuts: [
      { keys: ['N'], does: 'Next comment' },
      { keys: ['P'], does: 'Previous comment' },
    ],
  },
  {
    title: 'Side Navigation (Side-by-side mode)',
    shortcuts: [
      { keys: ['h', '←'], does: 'Focus left side' },
      { keys: ['l', '→'], does: 'Focus right side' },
    ],
  },
  {
    title: 'Actions',
    shortcuts: [
      { keys: ['v'], does: 'Toggle viewed state of current (or hovered) file' },
      { keys: ['Space'], does: 'Switch current (or hovered) file between diff and whole file' },
      {
        keys: ['Shift', 'V'],
        isCombo: true,
        does: 'Mark file as viewed and go to next unviewed file',
        isLong: true,
      },
      { keys: ['Shift', 'R'], isCombo: true, does: 'Refresh diff when changes detected' },
      { keys: ['c'], does: 'Add comment at current line' },
      { keys: ['d'], does: 'Look closer at the current line' },
      { keys: ['.'], does: 'Move cursor to center of viewport' },
      { keys: ['?'], does: 'Show/hide this help' },
    ],
  },
];

function ShortcutRow({ keys, isCombo, does, isLong }: Shortcut) {
  return (
    <div className={`flex justify-between text-sm ${isLong ? 'gap-4' : ''}`}>
      <div className={`flex ${isCombo ? 'items-center gap-1' : 'gap-2'}`}>
        {keys.map((key, index) => (
          <Fragment key={key}>
            {isCombo && index > 0 && <span className="text-github-text-muted">+</span>}
            <kbd className="px-2 py-1 bg-github-bg-tertiary border border-github-border rounded text-github-text-primary font-mono">
              {key}
            </kbd>
          </Fragment>
        ))}
      </div>
      <span className={`text-github-text-secondary ${isLong ? 'text-right' : ''}`}>{does}</span>
    </div>
  );
}

export function HelpModal({ isOpen, onClose }: HelpModalProps) {
  const { enableScope, disableScope } = useHotkeysContext();

  // Handle Escape key to close modal
  useHotkeys('escape', () => onClose(), { enabled: isOpen }, [onClose, isOpen]);

  // Manage scopes when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      // Disable navigation scope when help modal is open
      disableScope('navigation');
    } else {
      // Re-enable navigation scope when modal closes
      enableScope('navigation');
    }

    return () => {
      // Cleanup: ensure navigation scope is enabled
      enableScope('navigation');
    };
  }, [isOpen, enableScope, disableScope]);

  if (!isOpen) return null;

  return (
    <FloatingWindow
      label="Keyboard Shortcuts"
      title={<h2 className="text-sm font-semibold text-github-text-primary">Keyboard Shortcuts</h2>}
      initial={centered(896, window.innerHeight * 0.8)}
      fit="down"
      zIndex={50}
      closeLabel="Close help modal"
      onClose={onClose}
    >
      <div className="h-full min-h-0 overflow-y-auto">
        <div className="px-6 py-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {SHORTCUTS.map(({ title, shortcuts }) => (
            <section key={title}>
              <h3 className="text-sm font-semibold text-github-text-primary mb-2">{title}</h3>
              <div className="space-y-1">
                {shortcuts.map((shortcut) => (
                  <ShortcutRow key={shortcut.does} {...shortcut} />
                ))}
              </div>
            </section>
          ))}

          <div className="pt-4 border-t border-github-border lg:col-span-2">
            <p className="text-xs text-github-text-secondary">
              Shortcuts are disabled when typing in input fields.
            </p>
          </div>
        </div>
      </div>
    </FloatingWindow>
  );
}

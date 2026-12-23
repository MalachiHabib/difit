import { X } from 'lucide-react';

/** Says that something you did never reached the server, so the page still shows how it was. */
export function SaveFailed({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3 border-b border-github-danger bg-github-bg-secondary px-4 py-2 text-sm text-github-danger"
    >
      <span className="flex-1">That didn't save. Check that reins is running, then try again.</span>
      <button type="button" aria-label="Dismiss" onClick={onDismiss} className="rounded p-1">
        <X size={14} />
      </button>
    </div>
  );
}

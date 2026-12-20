import { useState } from 'react';

/** What the branch under test changes. Rewrite it for each feature you want someone to try. */
const NEWS = {
  title: 'Rounds, like on your desktop',
  before: 'One long line that mixed your rounds in with the files.',
  now: 'Whole change is every file in one scroll, like your desktop. Tap a name to fold it, the box to mark it viewed, a line to comment. Each round is one thing at a time: Looks right or Follow up.',
};

/**
 * Says what's new to whoever tries a development build, so the change is obvious on opening it.
 * Only development builds have it: `pnpm dev`, or `vite build --mode development` for a demo.
 */
export default function WhatsNew() {
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-28 right-3 max-md:hidden z-30 rounded-full bg-[#8957e5] px-3.5 py-2 text-sm font-semibold text-white shadow-lg"
      >
        What's new
      </button>
    );
  }
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 sm:items-center">
      <section
        role="dialog"
        aria-label="What's new"
        className="w-full max-w-xl space-y-3 rounded-t-2xl border-t-[6px] border-[#8957e5] bg-github-bg-primary p-5 text-github-text-primary sm:rounded-2xl"
      >
        <p className="text-sm font-bold uppercase text-[#8957e5]">New in this build</p>
        <h1 className="text-2xl font-bold">{NEWS.title}</h1>
        <div className="rounded-xl bg-github-bg-secondary px-4 py-3">
          <p className="text-sm font-semibold text-github-text-muted">Before</p>
          {NEWS.before}
        </div>
        <div className="rounded-xl border border-[#8957e5] bg-[#8957e5]/10 px-4 py-3">
          <p className="text-sm font-semibold text-[#8957e5]">Now</p>
          {NEWS.now}
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className="w-full rounded-xl bg-[#8957e5] py-3 font-semibold text-white"
        >
          Try it
        </button>
      </section>
    </div>
  );
}

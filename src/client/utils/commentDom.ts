/** Scrolls to a comment's card and flashes it, so the eye lands on it. */
export function flashThread(threadId: string): void {
  // The file may still be rendering, so look for the card a few times.
  const flash = (tries: number) => {
    const card = document.getElementById(`comment-thread-${threadId}`);
    if (!card) {
      if (tries > 0) window.setTimeout(() => flash(tries - 1), 100);
      return;
    }
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('ring-2', 'ring-github-accent');
    window.setTimeout(() => card.classList.remove('ring-2', 'ring-github-accent'), 1500);
  };
  window.setTimeout(() => flash(15), 50);
}

/** Closes the comment forms nothing was typed in, except one that holds `clicked`. */
export function closeEmptyCommentForms(clicked: Node): void {
  const emptyForms = document.querySelectorAll('form[data-empty="true"]');
  emptyForms.forEach((form) => {
    // Don't close if clicking inside the form itself
    if (!form.contains(clicked)) {
      const cancelButton = form.querySelector<HTMLButtonElement>('[data-comment-cancel="true"]');
      cancelButton?.click();
    }
  });
}

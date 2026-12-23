export function flashThread(threadId: string): void {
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

export function closeEmptyCommentForms(clicked: Node): void {
  const emptyForms = document.querySelectorAll('form[data-empty="true"]');
  emptyForms.forEach((form) => {
    if (!form.contains(clicked)) {
      const cancelButton = form.querySelector<HTMLButtonElement>('[data-comment-cancel="true"]');
      cancelButton?.click();
    }
  });
}

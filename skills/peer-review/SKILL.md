---
name: peer-review
description: Review someone else's branch in difit (a local GitHub-style diff viewer). You read the branch and leave a few comments on the lines worth raising with the author; the user talks them through and decides what to suggest. Read-only: it never edits the branch. Use when the user asks to review a teammate's or someone else's branch or PR, or runs /peer-review <branch>. For the user's own work use steer-review.
---

# Peer review

Someone else wrote the branch. You read it; the user decides what to raise with the author.
**Never change the branch:** no edits, commits or pushes, and never post anywhere for the user.
Launch, hub link and the wait loop work as in `steer-review`; the `difit` skill lists the
commands.

1. **Diff:** `git diff <base>...<branch>`. The base is the default branch
   (`git symbolic-ref --short refs/remotes/origin/HEAD`) unless the branch sits on another
   feature branch.
2. **Read it** against the repo's conventions (CLAUDE.md, convention skills) and the framework's
   current docs (checked, not from memory). Look for code that is more complicated than the job
   needs, and code that departs from how the rest of the repo does the same thing. For a large
   branch you may split the reading between two read-only agents.
3. **Comment only on what you'd actually raise with the author** and have confirmed by reading
   the line. Often that's a handful; sometimes none. No strengths, no tours, no weights. Say the
   problem and what to suggest in a line or two.

   ```json
   {
     "type": "thread",
     "filePath": "src/service.ts",
     "position": { "side": "new", "line": 42 },
     "body": "This wrapper has one caller, `load()`. Suggest inlining it."
   }
   ```

4. **Launch** from the main checkout against the remote branch, with `--merge-base` so changes
   merged in from the base don't show as the author's:

   ```
   difit hub --ensure
   difit <remote>/<branch> <base> --merge-base --background --title "<branch> · peer review" \
     --description "<one sentence>" --comment "$(cat <comments.json>)"
   ```

5. **Discuss.** When the user agrees, disagrees or reshapes a point, record it and ack the
   thread. Reply only to answer a question.
6. **Finish** when the user is done or the wait exits with code 2: list the agreed suggestions,
   one line each with `file:line`, for them to raise on the PR. Stop difit and delete the review
   files in the system temp folder under `peer-review/<branch>/`.

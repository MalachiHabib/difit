---
name: peer-review
description: Review someone else's branch in difit (a local GitHub-style diff viewer). Two agents read the branch independently for over-complicated code and departures from standard practice, and their findings land as comments on the exact lines, so the user can talk each one through and decide what to suggest to the author. Read-only: it never edits the branch. Use when the user asks to review a teammate's or someone else's branch or PR, or runs /peer-review <branch>. For the user's own work use steer-review.
---

# Peer review

Someone else wrote the branch and it's their PR; the user reviews it. You read, the user decides
what to suggest. **Never change the branch:** no edits, no commits, no pushes. If the
user wants it in an IDE, add a detached worktree (`git worktree add --detach`) for reading only,
and remove it at the finish. Findings are suggestions for the author, not fixes you make. Never draft comments for
the author or post anywhere. Launch, hub link and the wait
loop work as in `steer-review`, except that nothing is ever applied.

1. **Pick the diff:** `git diff <base>...<branch>`. The base is the default branch
   (`git symbolic-ref --short refs/remotes/origin/HEAD`) unless the branch sits on another
   feature branch.
2. **Split the reading between two read-only agents**, one area each, launched together. Brief
   each with its scope, the other's scope, the repo's conventions (CLAUDE.md and any convention
   skills), and two lenses:
   - **Simpler:** more files, layers or abstractions than the job needs, single-caller
     indirection, hand-rolled code the framework already provides.
   - **Standard:** departs from the framework's current docs (checked, not from memory) or from
     how sibling code does the same thing.

   Each returns at most 9 findings as JSON (`filePath`, new-side `line`, `kind`, `weight`,
   `body`), including 2 or 3 strengths and where its part of the change happens.

3. **Merge and cut** to about twelve you have confirmed by reading the line. Main parts and
   strengths are notes; the first note starts with "Start here." Each finding is a decision:
   the weight first, the problem, then options phrased as what to suggest to the author
   ("suggest X", "ask the author to X", "skip it"), never as edits. The user often answers
   with their own idea instead, and that answer stands.

   ```json
   {
     "type": "thread",
     "filePath": "src/service.ts",
     "position": { "side": "new", "line": 42 },
     "body": "High: this wrapper has one caller, `load()`.\n\n- (a) suggest inlining it into `load()` (recommended)\n- (b) skip it"
   }
   ```

4. **Launch** from the main checkout against the remote branch, never from a worktree of it, with
   `--merge-base`, so changes merged in from the base don't show as the author's. Attach a
   diagram for a large branch (steer-review's Widgets):

   ```
   difit hub --ensure
   difit <remote>/<branch> <base> --merge-base --background --title "<branch> · peer review" \
     --description "<one sentence>" --comment "$(cat <comments.json>)"
   ```

5. **Discuss** on each wake. When the user picks an option, record it as a suggestion and ack the
   thread; don't touch the code. Reply only to answer a question.
6. **Finish** when the user is done or the wait exits with code 2: list the suggestions the user
   agreed with, one line each with `file:line`, for them to raise on the PR. Stop difit,
   remove any reading worktree, and delete the review files in the system temp folder under
   `peer-review/<branch>/`.

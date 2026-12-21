---
name: peer-review
description: Review someone else's branch in difit (a local GitHub-style diff viewer). You read the branch and leave a few comments on the lines worth raising with the author; the user talks them through and decides what to suggest. Read-only: it never edits the branch. Use when the user asks to review a teammate's or someone else's branch or PR, or runs /peer-review <branch>. For the user's own work use steer-review.
---

# Peer review

Someone else wrote the branch. You read it; the user decides what to raise with the author.
**Never change the branch:** no edits, commits or pushes, and never post anywhere for the user.
Launch, hub link and the wait loop work as in `steer-review`; the `difit` skill lists the
commands.

**Everything goes in difit, never the chat.** Assume the user can't see the chat. Findings,
answers, summaries and follow-up passes are difit comments: a line thread for each point
(`"category": "problem"`), a reply on the thread it answers, and a general thread
(`"filePath": "general"`, line 1) for a whole-branch summary, which shows above the files.
Point at diagram views by name in backticks. In the chat, give only the hub link and a line saying
what you posted. Start `difit comment wait` (in the background) right after launch and after
every round, so the user is never left waiting.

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

4. **Diagram, always.** Draw how the change works as a whole, so the user can take it in before
   reading lines. Write it as LikeC4 to `overview.c4` in the review folder. In the satac repo
   follow `satac-context-map`; elsewhere use the same shape: one box per module or outside system
   the change touches, one arrow per call labelled with the method, the change marked in colour,
   and a `dynamic view` of the main flow in call order. Link each view to its code with `// lens`
   and `// files` lines (see Diagrams in `steer-review`). Run `difit widget check` until `OK`.
   When the user asks to see something later, add a view to the same file; it reloads in place.
5. **Launch** from the main checkout against the remote branch, with `--merge-base` so changes
   merged in from the base don't show as the author's:

   ```
   difit hub --ensure
   difit <remote>/<branch> <base> --merge-base --background --title "<branch> · peer review" \
     --description "<one sentence>" --comment "$(cat <comments.json>)" \
     --widget-file <overview.c4>
   ```

6. **Discuss.** When the user agrees, disagrees or reshapes a point, record it and ack the
   thread. Reply only to answer a question.
7. **Finish** when the user is done or the wait exits with code 2: post the agreed suggestions
   as a general thread, one line each with `file:line`, for them to raise on the PR. Once they've
   seen it, stop difit and delete the review
   files in the system temp folder under `peer-review/<branch>/`.

---
name: peer-review
description: Review someone else's branch in difit (a local GitHub-style diff viewer). Two agents read the branch independently for over-complicated code and departures from standard practice, and their findings land as comments on the exact lines, so the user can talk each one through and fix what they agree with locally. Use when the user asks to review a teammate's or someone else's branch or PR, or runs /peer-review <branch>. For the user's own work use steer-review.
---

# Peer review

Someone else wrote the branch; the user reviews it. You read, the user decides. Never draft
comments for the author or post anywhere. Launch, hub link and the review loop work as in
`steer-review`.

1. **Pick the diff:** `git diff <base>...<branch>`. The base is `main` unless the branch sits on
   another feature branch.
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
   the weight first, the alternative stated concretely, then options. The user often answers
   with their own idea instead, and that answer stands.

   ```json
   {
     "type": "thread",
     "filePath": "src/service.ts",
     "position": { "side": "new", "line": 42 },
     "body": "High: this wrapper has one caller; inline it into `load()`.\n\n- (a) inline it (recommended)\n- (b) leave it"
   }
   ```

4. **Launch** with `--merge-base`, so changes merged in from the base don't show as the author's,
   and attach a module map for a large branch (steer-review's Widgets):

   ```
   difit <branch> <base> --merge-base --background --title "<branch> · peer review" \
     --description "<one sentence>" --comment "$(cat <comments.json>)"
   ```

5. **Discuss and fix** on each wake. When the user picks an option, make the change in the
   working tree and ack the thread. Reply only to answer a question or when you did something
   different. Don't commit or push unless asked.
6. **Finish** when the user is done or the wait exits with code 2: list what changed locally,
   stop difit, and delete `$TMPDIR/peer-review/<branch>/`, where the review files live.

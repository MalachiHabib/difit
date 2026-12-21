---
name: steer-review
description: Open a branch or PR slice in difit (a local GitHub-style diff viewer) so the user can review it and steer the code through inline comments. Use when the user asks to open, review, inspect or look at a branch, slice, part or PR in difit or "the review", or after finishing a large change set they will want to check.
---

# Steer review

The user reads the diff in difit. Their comments are how they change the code: each one is an
instruction or a question, and you act on it. Your own comments are rare. The user can read the
diff; don't narrate it. Follow the repo's conventions for base branch, diagrams, commits and
pushing; the `difit` skill lists the commands.

## Comment only when it earns its place

Before launching, ask of every comment you want to add: would the user be worse off without it?
Most changes need none. Add one only for:

- **A decision you can't make alone:** the answer changes the code. Ask it plainly, give your
  pick and why in one line. Offer lettered options only when there are real alternatives.
- **A risk you couldn't verify:** say what to check.

No tours, no "start here", no praise, no summaries of what a file does. One or two lines each,
the point first. If nothing clears the bar, launch with no comments.

```json
{
  "type": "thread",
  "filePath": "src/foo.ts",
  "position": { "side": "new", "line": 42 },
  "body": "Retry here or fail fast? I'd fail fast: the caller already retries."
}
```

Line numbers are on the new side. If the repo has rules for code comments, check the comments the
diff adds against them (`git diff <base> | grep -E '^\+\s*(/\*\*|\*|//|#)'`).

## Launch

1. Stop your previous review by its pid, never `pkill -f difit`.
2. Launch from the worktree that has the branch checked out, with `.` as the target, so edits
   show up live. A slice in a chain is compared to the branch below it, not the default branch.
   Run `git add -N` on new files first.

   ```
   difit hub --ensure
   difit . <base> --background --title "<branch>" --description "<one sentence>" \
     --comment "$(cat <comments.json>)" --widget-file <review-dir>/discuss.c4
   ```

   Always attach `discuss.c4`, even as an empty model with one `index` view. Widget files reload
   in place; add another later with `difit widget attach --port <port> <file>`. Comments and
   rounds survive a relaunch.

3. Give the user only the `hubUrl` from the launch output and the pid.

## Loop

1. Run `difit comment wait --port <port>` in the background. It exits when the user sends and
   prints their comments.
2. Handle each comment by its lane:
   - **Instruction** ("make this package private"): do it, ack it. No reply.
   - **Discussion** ("this dependency seems weird", "can I see this?"): talk it through before
     changing code, usually with a diagram (below). Change code only once the user has said what
     they want, or when the change is small and obviously what they're after; say which you did.
     Leave their other comments alone.
   - **Approach** (a general comment that questions the whole change): answer with a plan, not
     code: verdict, before/after diagram, what it keeps, drops and adds, and what happens to their
     open comments. Build it only once they choose it.

   Work on the branch the file belongs to and rebase the branches above it. The user's answer
   stands even when it isn't one of your options.

3. Ack each done comment with `difit comment ack --port <port> <path>:L<line> ...`. Reply
   (`difit comment add`, `"type":"reply"`) only when you did something different, need a
   decision, or were asked a question. A general (chat) comment always gets a reply.
4. A chat message starting `Hide from the diff:` means run
   `difit noise hide --port <port> '<glob>' ...`, then ack it.
5. Don't write summaries: difit shows what changed, from the code. Wait again with `--after <n>` (the
   send number from the last output line); that tells the user the round is ready.

Each send starts a round. The user sees each round's comments, your replies, and what
changed in the code, worked out by difit; they can go back to any earlier round.

Keep review edits uncommitted so they show live and acks stay on their lines. Relaunch only when
the base moves; then add `--clean` and re-add the open threads (the user's with
`"author": "User"`).

## Design questions

The user can look closer at one spot and ask about it. That isn't a send: `difit comment wait`
prints `Design question <id>` with the place, and how to answer.

- Answer with `difit look answer --port <port> <id> "<markdown>"`, then wait again with the same
  `--after <n>`. Answer first, before other work: the user is waiting on that screen.
- Show it, don't describe it. A line that is only `` `src/a.ts:10-24` `` draws that code, so never
  paste existing code. Use a ` ```mermaid ` diagram for how parts interact, and a short code block for
  code that doesn't exist yet. One or two sentences around them.
- When they ask for another way, give one proposal and what it costs. The user can turn any answer
  into a comment as it stands, so it must make sense on its own.
- Don't change code for a question. A comment that starts `Build this:` is the go-ahead.
- A send may list code that is still being designed. Leave that code alone and do the rest.

## Diagrams

When the user asks to see something, write it into `discuss.c4` (LikeC4). It reloads live, so
their comments stay put. Check it with `difit widget check` until `OK`, then reply on their
thread naming the view in backticks (`` `authFlow` ``): in replies, a view's name
in backticks opens it. difit keeps the diagram as it was at each send, so a round shows the views
it added or changed. Draw so they can drill down: the modules involved, with the relation
under discussion styled (`include a -> b with { color red line dashed }`); the method or flow in
question; and optionally one alternative as a `dynamic view`.

Link each view to the code so it opens from a **◇ Diagram** chip on that code, and so hovering
the diagram lights up the diff. Add comment lines at the top of the file:

```
// lens <view>: <file>:<from>-<to>             the code the view explains; the chip sits on <from>
// lines <a> -> <b> @ <file>:<n>,<n>           the lines behind an arrow
// files <element> @ <file>, <file>            the files behind a box
```

The user comments on a box or arrow by clicking it; the comment points at its `.c4` line. A
change they ask for on the diagram is a change to the code: update both. If the repo's
conventions name a command that generates a module map, start from its output.

## Approve

The user finishes from **Wrap up**, at the end of the last round. Each step wakes your
`difit comment wait`, and the output ends with what to do. Wait again after each one, with
`--after <n>`: that is how difit knows you're done.

1. `Commit`, asked: test, then `difit commit propose --port <port> --message "<msg>"`.
2. `Commit`, approved: fold the edits into the right commits, the way the repo's conventions say,
   with exactly the approved message. Don't push.
3. `Push`: the user said yes, so push the branch. Never push without this or their word in chat.

If a commit or a push fails, say why in a general comment before you wait again; difit offers the
step again. If they approve in chat instead, do the same there, and ask before pushing.

Stop difit and delete the review directory once the user says they're finished.

## Review directory

Keep review files in the system temp folder (`$TMPDIR`, `/tmp` or `%TEMP%`) under
`steer-review/<branch>/`, never in the repo, with a status line (branch, base, pid, port, last
send number). Read it when resuming.

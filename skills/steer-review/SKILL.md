---
name: steer-review
description: Open a branch or PR slice in reins (a local GitHub-style diff viewer) so the user can review it and steer the code through inline comments. Use when the user asks to open, review, inspect or look at a branch, slice, part or PR in reins or "the review", or after finishing a large change set they will want to check.
---

# Steer review

The user reads the diff in reins. Their comments are how they change the code: each one is an
instruction or a question, and you act on it. Your own comments are rare. The user can read the
diff; don't narrate it. Follow the repo's conventions for base branch, diagrams, commits and
pushing. Read the `reins` skill first: it has the features, when each one helps, and how to draw
diagrams.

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

1. Close only your own previous review, with `reins stop --review <id>`. Launching the same diff again
   replaces it by itself. Never use `reins hub --stop` or `pkill -f reins`: other reviews share the hub.
2. Launch from the worktree that has the branch checked out, with `.` as the target, so edits
   show up live. A slice in a chain is compared to the branch below it, not the default branch.
   Run `git add -N` on new files first.

   ```
   reins . <base> --background --title "<branch>" --description "<one sentence>" \
     --comment "$(cat <comments.json>)"
   ```

   Attach a diagram only when there is something to draw: `--widget-file <file>` at launch, or
   `reins widget attach --review <id> <file>` later. Widget files reload in place. Comments and
   rounds survive a relaunch.

3. Give the user only the `url` from the launch output. The `review` in it is the id for every
   command below.

## Loop

1. Run `reins comment wait --review <id>` in the background. It exits when the user sends and
   prints their comments.
2. Handle each comment by its lane:
   - **Instruction** ("make this package private"): do it, ack it. No reply.
   - **Discussion** ("this dependency seems weird", "can I see this?"): talk it through before
     changing code, with a diagram when it helps (see Diagrams in the `reins` skill).
     Change code only once the user has said what they want, or when the change is small and
     obviously what they're after; say which you did. Leave their other comments alone.
   - **Approach** (a general comment that questions the whole change): answer with a plan, not
     code: verdict, before/after diagram, what it keeps, drops and adds, and what happens to their
     open comments. Build it only once they choose it.

   Work on the branch the file belongs to and rebase the branches above it. The user's answer
   stands even when it isn't one of your options.

3. Ack each done comment with `reins comment ack --review <id> <path>:L<line> ...`. Reply
   (`reins comment add`, `"type":"reply"`) only when you did something different, need a
   decision, or were asked a question. A general (chat) comment always gets a reply.
4. A chat message starting `Hide from the diff:` means run
   `reins noise hide --review <id> '<glob>' ...`, then ack it.
5. Don't write summaries: reins shows what changed, from the code. Wait again with `--after <n>` (the
   send number from the last output line); that tells the user the round is ready.

Each send starts a round. The user sees each round's comments, your replies, and what
changed in the code, worked out by reins; they can go back to any earlier round.

Keep review edits uncommitted so they show live and acks stay on their lines. Relaunch only when
the base moves; then add `--clean` and re-add the open threads (the user's with
`"author": "User"`).

## Design questions

The user can look closer at one spot and ask about it. That isn't a send: `reins comment wait`
prints `Design question <id>` with the place, and how to answer.

- Answer with `reins look answer --review <id> <question-id> "<markdown>"`, then wait again with the same
  `--after <n>`. Answer first, before other work: the user is waiting on that screen.
- Show it, don't describe it. A line that is only `` `src/a.ts:10-24` `` draws that code, so never
  paste existing code. Use a ` ```mermaid ` diagram for how parts interact, and a short code block for
  code that doesn't exist yet. One or two sentences around them.
- When they ask for another way, give one proposal and what it costs. The user can turn any answer
  into a comment as it stands, so it must make sense on its own.
- Don't change code for a question. A comment that starts `Build this:` is the go-ahead.
- A send may list code that is still being designed. Leave that code alone and do the rest.

## Approve

The user finishes from **Wrap up**, at the end of the last round. Each step wakes your
`reins comment wait`, and the output ends with what to do. Wait again after each one, with
`--after <n>`: that is how reins knows you're done.

1. `Commit`, asked: test, then `reins commit propose --review <id> --message "<msg>"`.
2. `Commit`, approved: fold the edits into the right commits, the way the repo's conventions say,
   with exactly the approved message. Don't push.
3. `Push`: the user said yes, so push the branch. Never push without this or their word in chat.

If a commit or a push fails, say why in a general comment before you wait again; reins offers the
step again. If they approve in chat instead, do the same there, and ask before pushing.

Close the review (`reins stop --review <id>`) and delete the review directory once the user says they're finished.

## Review directory

Keep review files in the system temp folder (`$TMPDIR`, `/tmp` or `%TEMP%`) under
`steer-review/<branch>/`, never in the repo, with a status line (branch, base, review id, last
send number). Read it when resuming.

---
name: steer-review
description: Open a branch or PR slice in difit (a local GitHub-style diff viewer) with the agent's questions pre-loaded on the exact lines that need a decision, so the user can steer with short inline answers. Use when the user asks to open, review, inspect or look at a branch, slice, part or PR in difit or "the review", or after pushing a large change set they will want to check.
---

# Steer review

The user reviews in difit and answers only what matters. You do the reading and point at the lines.

## Open the review

1. **Close your previous review** by its pid, never with `pkill -f difit`.
2. **Pick the diff.** A slice in a chain is compared to the branch below it, not to `main`.
   Launch from the worktree that has the branch checked out, with `.` as the target, so commits
   and edits show up without a relaunch. Run `git add -N` on new files first, or they're missing.
3. **Check the comments the diff adds** against the doc comment rules in CLAUDE.md or AGENTS.md
   (`git diff <base> | grep -E '^\+\s*(/\*\*|\*|//|#)'`). Cut anything from building it rather
   than from the code.
4. **Write about ten review comments** to a JSON array in the review directory. Line numbers are
   on the new side.
   - 3 to 6 notes on where the change happens. The first starts with "Start here." and names
     the files safe to skim.
   - Questions only where the answer changes the code, with lettered options, recommended
     first. The user often answers with their own idea instead, and that answer stands.
   - Risks worth a manual check, each with one concrete check or fix.

   difit sorts threads by what they ask: options or a `?` waits on the user, anything else is a
   note. Keep `?` out of notes. Keep each comment to a line or two, the point first.

   ```json
   {
     "type": "thread",
     "filePath": "src/foo.ts",
     "position": { "side": "new", "line": 42 },
     "body": "Should X do Y?\n\n- (a) ... (recommended)\n- (b) ..."
   }
   ```

5. **Draw the shape** of a large change (see Widgets), then launch in the background:

   ```
   difit . <base> --background --title "<ticket or branch> · steer review" \
     --description "<one sentence>" --comment "$(cat <comments.json>)" \
     --widget-file <review-dir>/module-map.c4
   ```

   Make sure the hub is running, then give the user only the hub link,
   `http://localhost:4960/#<encodeURIComponent(url from the launch output)>`, and the pid. Never
   give the review's own URL.

   ```
   curl -sf localhost:4960/api/sessions >/dev/null || (nohup difit hub --no-open >/dev/null 2>&1 &)
   ```

## Review loop

1. Run `difit comment wait --port <port>` in the background. It exits when the user presses
   **Send to agent** and prints their comments. A send only reaches you while it runs.
2. Apply the answers on the branch the file belongs to, and rebase the branches above it.
3. **Mark each change as actioned.** When you did what was asked, run
   `difit comment ack --port <port> <path>:L<line> ...` on the user's thread. difit shows it as
   actioned on that line, which is how the user sees the change is done, so the thread must
   survive: keep the edits in the working tree during the review (see Relaunching) rather than
   rewriting the reviewed commit. Reply (`difit comment add`, `"type":"reply"`) only when you did
   something different, need a decision, or were asked a question.
4. **Chat** (general threads) always gets a reply; add its `threadId` from
   `difit comment get --format json`. A chat message starting `Hide from the diff:` asks you to
   hide files: run `difit noise hide --port <port> '<glob>' ...` with globs checked against
   `git diff --name-only <base>`, then ack it.
5. **Say what changed.** When a change is done, add one general comment listing what changed,
   one short line per change, no explanation. Post it after any relaunch so it isn't lost.
6. Remove a thread (`difit comment remove`) only when its lines or question are gone. Never
   restate an old comment.
7. Wait again with `--after <n>`, the send number from the last line of the output.

**Asks.** What if and Diagram threads are questions; don't change code for them. What if: a
verdict, the alternative as a `diff` block, and the trade-off in two bullets. Diagram: a
`mermaid` block, checked with `difit widget check`.

**Relaunching** loses the comments and the actioned marks, so do it only when the base moves.
Review a commit slice as `difit . <base>`, not `difit <commit> <base>`: edits then show up live
and the threads keep their marks. Leave review edits uncommitted, and fold them into the right
commits only on approval. If you must relaunch, add `--clean` and re-add the open threads with
`--comment`. Re-add the user's threads with `"author": "User"`, then ack the actioned ones: difit
only counts a thread as done, hidden behind a purple dot on the line, when a user message is
followed by the agent's reply. Widget files reload in place; a new one needs a relaunch.

## Approve and push

On approval, test, commit and push the way the repo's conventions say. If the user presses
**Commit**, the wait output ends with a `Commit` section: send a message with
`difit commit propose --port <port> --message "<msg>"`, wait again, and commit with exactly the
approved message.

## Widgets

Attach a widget with `--widget-file <path>` for a change that crosses modules or rewires
collaborators. Check each with `difit widget check <files>` until it prints `OK`. Widget files
reload in place; adding one needs a relaunch. The types:

- **LikeC4** (`.c4`): a module map of what the change touches plus one hop, with a `dynamic view`
  for a flow where order matters. Shows in the Overview tab.
- **Mermaid** (`.mmd`): a `classDiagram` for reshaped types. A class named after a changed file
  links to it.
- **Markdown** (`.md`): pseudocode for a design before it's built, or a reading list. The first
  `#` heading is the tab name, and its Source view takes line comments.
- **Plan page** (`.html`): a static page, with no scripts, explaining which module calls which.
  It opens from a **View plan** button in the top bar.

For a satac Central branch, generate the module map from the compiled code rather than drawing it:

```
~/dev/modulith-c4/central.sh <module>,<module> > <review-dir>/module-map.c4
```

Name the modules the change touches and their neighbours by Spring Modulith identifier
(`profile`, `correspondence.template`), or pass none for all of Central. It draws each module, its
`@NamedInterface` API packages and its real dependencies, with an overview and one view per
module. It compiles Central first, so it takes about a minute. To mark what the change did,
append the `specification` and `global` blocks below and tag modules with
`model { extend profile { #changed } }`.

Each diagram shows one state. If the wiring changes, draw `1-before.c4` and `2-after.c4` with the
same names and layout. For anything else, read `src/client/widgets/` in the difit repo.

Mark with these tags, and keep the `global` block so they render:

```
specification {
  element context
  element component
  tag added
  tag changed
  tag removed
  tag assumed
}
global {
  styleGroup marks {
    style element.tag = #added { color green }
    style element.tag = #changed { color amber }
    style element.tag = #removed {
      color red
      opacity 40%
    }
    style element.tag = #assumed {
      color muted
      border dashed
    }
  }
}
model {
  orders = context 'Orders' {
    OrderService = component 'Order service' { #changed }
  }
  A1 = component 'Assumes OrderChanged fires once per save' { #assumed }
  OrderService -> A1
}
views {
  view index {
    title 'Module map'
    include *, orders.*
    global style marks
  }
}
```

## Review directory

Keep review files in `$TMPDIR/steer-review/<ticket or branch>/`, never in the repo: comments,
diagrams, and a status line (branch, base, pid, port, last send number). Read it when resuming.
Delete it and stop difit once everything is pushed.

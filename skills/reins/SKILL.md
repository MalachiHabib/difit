---
name: reins
description: The reins toolbox. What reins (a local diff viewer for reviewing with an agent) can do, when each feature helps, and how this user wants to work with it in this repo. Read before any steer or peer review, or when the user asks what reins can do or wants to change how reviews work.
---

# reins

reins is a toolbox. It doesn't decide how the user works; the user does, once per repo.

## The toolbox

Pick what helps this change. Nothing here is required.

- **Review a diff:** `reins . <base> --background` opens a review. `--comment` preloads threads on
  lines, `--widget-file` attaches a diagram, Markdown or a plan page, `--title` and `--description`
  label it, `--view file` opens every file whole rather than as a diff (comments on any line come
  back like diff comments). Use File view when the whole file matters more
  than the change. Run as many reviews as you like.
- **One hub:** one page over every open review. A launch starts it if it isn't running, and prints the
  review's id and its link. Every other command takes that id as `--review <id>`. The same diff in the
  same worktree keeps its id, so launching again replaces the review and its link still works.
  It keeps its widgets too, unless you pass new ones or `--clean`.
- **Talk on lines:** `reins comment wait` blocks until the user presses **Send**.
  `comment add`, `ack`, `get` and `remove` answer, mark done and tidy threads.
- **Talk about the whole change:** a thread with `"filePath": "general"` shows at the top of
  **Files changed**, and the user can reply to it. Use it for a point that belongs to no single line.
- **Rounds:** each send is a round. reins shows what changed in the code by itself, and opens the
  round to the user once you run `comment wait --after <n>` again.
- **Commit and push:** once every comment is settled, the last round's **Wrap up** offers **Commit**:
  propose a message with `reins commit propose`, and commit once they approve it. Then it asks
  whether to push. Push only when they say so.
- **Ask the agent:** `d` on a line, or **Ask the agent** in a comment box, opens a floating bar where
  the user talks to you while the diff stays in view. **Look around** in it shows the code with what
  uses it and what it uses. A question reaches your `reins comment wait` without starting a round;
  answer with `reins look answer`. They turn an answer into a comment with **Build this**.
- **Hide noise:** `reins noise hide '<glob>'` hides files in this review only.
  Use it when the user asks, or offer it for generated files that bury the change.
- **Widgets:** `reins widget check <files>` checks them; `reins widget attach --review <id> <files>`
  adds them to an open review, such as a Markdown summary page. Edits to an attached file show live.
- **Diagrams:** a widget that shows how parts fit together (below). Use one when a change crosses
  modules, when order matters, or when the user asks to see something. Skip it for a change that
  reads fine as a diff.
- **Skills:** `steer-review` for the user's own work, `peer-review` for someone else's.

## Commands

```sh
reins                      # review HEAD in the browser
reins . main               # review the working tree against main
reins . main --view file   # the same, every file shown whole
reins hub                  # one page over every open review (port: $REINS_HUB_PORT or 4960)
```

| Command                                                | What it does                                                                             |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `reins . <base> --background`                          | Open a review, print `{ review, url }`                                                   |
| `reins . <base> --view file`                           | Open it with every file shown whole, not as a diff                                       |
| `reins stop --review <id>`                             | Close a review. Its comments stay saved                                                  |
| `reins hub --ensure`                                   | Start the hub if it isn't running, print its URL                                         |
| `reins hub --stop`                                     | Close every review, the user's others too, and stop the hub                              |
| `reins clean`                                          | Close every review and delete all saved comments, in every repo. Only when the user asks |
| `reins comment wait --review <id>`                     | Wait for **Send**, print the comments                                                    |
| `reins comment add / ack / get / remove`               | Answer, mark done, read and tidy threads                                                 |
| `reins commit propose --review <id> --message <m>`     | Propose a commit message for approval                                                    |
| `reins look answer --review <id> <question-id> '<md>'` | Answer a question asked while looking closer at code                                     |
| `reins noise hide --review <id> '<glob>'`              | Hide files in this review only                                                           |
| `reins widget check <files>`                           | Check a diagram, Markdown or plan page widget                                            |
| `reins widget attach --review <id> <files>`            | Add widget files to an open review                                                       |

Run `reins <command> --help` for every option; `reins comment add --help` shows the comment JSON.
`comment wait`, `commit propose`, `look answer`, `stop` and `widget check` take `--json`. Read the
`warnings` that `comment add` prints: they name comments the user can't see on a line.

## Diagrams

Follow the repo's diagram conventions if it has any, and start from its generated module map if it
has a command for one. Otherwise write LikeC4 in a `.c4` file in the review directory: one box per
module or outside system the change touches, one arrow per call labelled with the method, and the
change in colour. Use a `dynamic view` for a flow in call order or for an alternative. Style the
relation under discussion with `include a -> b with { color red line dashed }`.

Run `reins widget check` until `OK`, then attach the file. It reloads live, so add later views to
the same file. In a comment, a view's name in backticks (`` `authFlow` ``) opens it. reins keeps the
diagram as it was at each send, so a round shows the views it added or changed.

Link each view to the code so it opens from a **◇ Diagram** chip on that code, and so hovering
the diagram lights up the diff. Add comment lines at the top of the file:

```
// lens <view>: <file>:<from>-<to>             the code the view explains; the chip sits on <from>
// lines <a> -> <b> @ <file>:<n>,<n>           the lines behind an arrow
// files <element> @ <file>, <file>            the files behind a box
```

The user comments on a box or arrow by clicking it; the comment points at its `.c4` line. In a
steer review, a change they ask for on the diagram is a change to the code: update both.

## Ask how they want to work

Read the repo's agent instructions (CLAUDE.md, AGENTS.md or similar). If they don't already say
how to work with reins, show the user the toolbox in a few lines and ask, in one message, only what
you can't work out from the repo:

- Which branch do reviews compare against, and how are branches named?
- How should commits be made, and where do pushes go?
- Diagrams: none, Mermaid, LikeC4, or a command the repo has that generates one?
- What should a review open with: questions on lines, a short verdict, a diagram, nothing?
- Anything to always hide from diffs?

Offer to save the answers in a short "Working with reins" section of the repo's agent instructions,
using their words, and save only what they agree to. Leave out anything they didn't answer. Follow
the section on every review after that.

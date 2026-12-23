---
name: reins
description: What reins (a local diff viewer for reviewing with an agent) can do, and how this user wants to work with it in this repo. Use before a steer or peer review in a repo whose conventions don't yet say how to work with reins, or when the user asks what reins can do or wants to change how reviews work.
---

# reins

reins is a toolbox. It doesn't decide how the user works; the user does, once per repo.

## The toolbox

- **Review a diff:** `reins . <base> --background` opens a review. `--comment` preloads threads on
  lines, `--widget-file` attaches a diagram, Markdown or a plan page, `--title` and `--description`
  label it, `--view file` opens every file whole rather than as a diff (comments on any line come
  back like diff comments). Run as many reviews as you like.
- **One hub:** `reins hub --ensure` starts the hub if it isn't running and prints its URL. It lists
  every running review. A launch prints `hubUrl`, the hub link to that review.
- **Talk on lines:** `reins comment wait` blocks until the user presses **Send**.
  `comment add`, `ack`, `get` and `remove` answer, mark done and tidy threads.
- **Talk about the whole change:** a thread with `"filePath": "general"` shows at the top of
  **Files changed**, and the user can reply to it.
- **Rounds:** each send is a round. reins shows what changed in the code by itself, and opens the
  round to the user once you run `comment wait --after <n>` again.
- **Commit and push:** once every comment is settled, the last round's **Wrap up** offers **Commit**:
  propose a message with `reins commit propose`, and commit once they approve it. Then it asks
  whether to push. Push only when they say so.
- **Look closer:** `d` on a line, or **Look closer** in a comment box, shows the code with what uses it
  and what it uses, and the user can ask you about it there. A question reaches your
  `reins comment wait` without starting a round; answer with `reins look answer`. They turn an answer
  into a comment with **Build this**.
- **Hide noise:** `reins noise hide '<glob>'` hides files from this repo's diffs, in every worktree.
- **Widgets:** `reins widget check <files>` checks them; `reins widget attach --port <p> <files>` adds
  them to a running review, such as a Markdown summary page. Edits to an attached file show live.
- **Skills:** `steer-review` for the user's own work, `peer-review` for someone else's.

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

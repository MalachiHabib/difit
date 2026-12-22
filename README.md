# difit

A local diff viewer for reviewing changes together with a coding agent. The agent opens a review
with questions on the lines that need a decision; you answer inline, press **Send**, and
watch it act. One hub window shows every running review.

difit is a toolbox, not a workflow. How you work (base branch, branch names, diagrams, commits,
pushing) lives in your repo's own agent instructions, not in difit.

## Install

```sh
pnpm install && pnpm build
npm link            # puts `difit` on your PATH
difit skills install  # links the agent skills into $CLAUDE_CONFIG_DIR/skills or ~/.claude/skills
```

Use `difit skills install --dir <folder>` for another agent's skills folder.

## Use

```sh
difit                      # review HEAD in the browser
difit . main               # review the working tree against main
difit . main --view file   # the same, every file shown whole (comments on any line)
difit hub                  # one window over every running review (port: $DIFIT_HUB_PORT or 4960)
```

Ask your agent to open a review (the `steer-review` skill) or to review someone else's branch
(`peer-review`). The first time in a repo, the `difit` skill asks how you want to work and offers
to save your answers in the repo's agent instructions.

## Agent commands

| Command                                         | What it does                                         |
| ----------------------------------------------- | ---------------------------------------------------- |
| `difit . <base> --background`                   | Open a review, print `{ port, url, pid, hubUrl }`    |
| `difit . <base> --view file`                    | Open it with every file shown whole, not as a diff   |
| `difit hub --ensure`                            | Start the hub if it isn't running, print its URL     |
| `difit comment wait --port <p>`                 | Wait for **Send**, print the comments                |
| `difit comment add / ack / get / remove`        | Answer, mark done, read and tidy threads             |
| `difit commit propose --port <p> --message <m>` | Propose a commit message for approval                |
| `difit look answer --port <p> <id> '<md>'`      | Answer a question asked while looking closer at code |
| `difit noise hide --port <p> '<glob>'`          | Hide files from this repo's diffs, in every worktree |
| `difit widget check <files>`                    | Check a diagram, Markdown or plan page widget        |
| `difit widget attach --port <p> <files>`        | Add widget files to a running review                 |

Run `difit <command> --help` for every option.

**Diff** or **File**, above the files, shows every file as its changes or whole; each file's
header, or **Space** on the file you're on, switches it alone. File view shows the file as it is in the reviewed revision, with
comments on any line. They are the same comments as on the diff's new side, so the agent gets
them the same way. A stdin diff, deleted files and images have no File view.

## Settings

- `DIFIT_HUB_PORT`: the hub's port.
- `DIFIT_EDITOR` or `EDITOR`: a preset id (`vscode`, `jetbrains`, `zed`, ...) or a command like
  `nvim` for **Open in editor**. The settings page overrides it.
- `DIFIT_CONFIG_DIR`: where settings and running sessions are kept (default `~/.difit`).

## License

[MIT](LICENSE). An independent project, not affiliated with
[yoshiko-pg/difit](https://github.com/yoshiko-pg/difit), whose code it started from.

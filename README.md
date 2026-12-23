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

## Build

```sh
mise install
git checkout main && git pull
pnpm install && pnpm build
```

This builds to `dist/cli/index.js`, which the global `difit` command links to, whatever folder you run
it from.

To run while developing, run `pnpm dev`.

## Settings

- `DIFIT_HUB_PORT`: the hub's port.
- `DIFIT_EDITOR` or `EDITOR`: a preset id (`vscode`, `jetbrains`, `zed`, ...) or a command like
  `nvim` for **Open in editor**. The settings page overrides it.
- `DIFIT_CONFIG_DIR`: where settings and running sessions are kept (default `~/.difit`).

Forked from [yoshiko-pg/difit](https://github.com/yoshiko-pg/difit) (MIT).

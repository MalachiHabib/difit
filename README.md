# <img src="public/logo.svg" alt="reins" height="88" />

A local diff viewer for reviewing changes together with a coding agent. The agent opens a review
with questions on the lines that need a decision; you answer inline, press **Send**, and
watch it act. One hub window shows every running review.

reins is a toolbox, not a workflow. How you work (base branch, branch names, diagrams, commits,
pushing) lives in your repo's own agent instructions, not in reins.

## Install

```sh
pnpm install && pnpm build
npm link            # puts `reins` on your PATH
reins skills install  # links the agent skills into $CLAUDE_CONFIG_DIR/skills or ~/.claude/skills
```

Use `reins skills install --dir <folder>` for another agent's skills folder.

## Build

```sh
mise install
git checkout main && git pull
pnpm install && pnpm build
```

This builds to `dist/cli/index.js`, which the global `reins` command links to, whatever folder you run
it from.

To run while developing, run `pnpm dev`.

## Settings

- `REINS_HUB_PORT`: the hub's port.
- `REINS_EDITOR` or `EDITOR`: a preset id (`vscode`, `jetbrains`, `zed`, ...) or a command like
  `nvim` for **Open in editor**. The settings page overrides it.
- `REINS_CONFIG_DIR`: where settings and running sessions are kept (default `~/.reins`).

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).

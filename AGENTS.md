# difit

- `src/cli` parses commands, `src/server` serves the diff and the hub, `src/client` is the React
  UI, `src/utils` and `src/types` are shared. Tests sit next to the code as `*.test.ts(x)`.
- `pnpm install`, then `pnpm dev`, `pnpm test`, `pnpm build`. Versions are pinned in `mise.toml`.
- `pnpm check`, `pnpm format`, `pnpm knip`, `pnpm test` and `pnpm build` must pass. GitHub
  runs them on every pull request (`.github/workflows/pr.yml`); nothing runs them on commit.
- Strict TypeScript, no `any`, `import type` for types. Components in PascalCase.
- Conventional commit prefixes (`feat:`, `fix:`, `docs:`, `refactor:`).

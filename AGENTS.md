# reins

A local diff viewer where a person and a coding agent review changes together, with one hub over
every review. Goal: work on several changes at once, understand the code, and stay in control.

## Rules

- **A toolbox, not a workflow.** No project, person, agent CLI or OS baked in. How someone works
  (base branch, branch names, tickets, diagrams, verdicts, pushing) lives in their repo's agent
  instructions, written with the `reins` skill. Never in reins' code or skills.
- **One server, many reviews.** `REINS_HUB_PORT` (default 4960). Each review sits at `/r/<id>`, and
  everything stays local.
- **Agents talk to reins only through the CLI** (`comment`, `commit propose`, `noise hide`, `hub
--ensure`). Shared protocol strings live in `src/utils/reviewProtocol.ts`.
- **Simple and fast.** The server owns the state. An action is one call; the page polls
  `/api/state` and loads again only what it says changed. No other polling, no live connection.

## Code

- `src/review` is the core: a review has rounds and comments (`model.ts`), and everything that can
  happen to one is a method on `Review` (`review.ts`). Plain TypeScript: no Express, Commander or
  React. New behaviour goes here first.
- The rest are thin adapters. `src/server` turns HTTP calls into calls on the core (`hub.ts` holds
  every review, `routes/` the API). `src/cli` turns commands into the same HTTP calls, as the
  server holds the live review. `src/client` is the React page, with a folder per
  thing it shows (`comments/`, `rounds/`, `diff/`). Its server calls are in `api/`: `api.ts`
  makes them with axios, a service per endpoint names them, and hooks run them with `useQuery` and
  `useMutation`. Retries and errors are set once, in `queryClient.ts`. `src/git` reads the repository.
- `src/utils` and `src/types` are shared. Tests sit next to the code as `*.test.ts(x)`; test a rule
  on the core, not through HTTP.
- `bun install`, then `bun dev`, `bun run test`, `bun run build`. reins runs on Bun, and `bun test` is
  not the test runner: Vitest is. Versions are pinned in `mise.toml`.
- `bun run check`, `format`, `knip`, `test` and `build` must pass. GitHub
  runs them on every pull request (`.github/workflows/pr.yml`); nothing runs them on commit.
- **No code comments** unless one is absolutely essential: a directive or type a tool reads, or a
  trap the code can't show and a reader would get wrong. Say it with names and small functions.
- Strict TypeScript, no `any`, `import type` for types. Components in PascalCase.
- Conventional commit prefixes (`feat:`, `fix:`, `docs:`, `refactor:`).

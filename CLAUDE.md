# difit

@AGENTS.md

A local diff viewer where a person and a coding agent review changes together, with one hub over
every review. Goal: work on several changes at once, understand the code, and stay in control.

## Rules

- **A toolbox, not a workflow.** No project, person, agent CLI or OS baked in. How someone works
  (base branch, branch names, tickets, diagrams, verdicts, pushing) lives in their repo's agent
  instructions, written with the `difit` skill. Never in difit's code or skills.
- **One hub, many reviews.** `DIFIT_HUB_PORT` (default 4960). Hub and reviews stay local.
- **Agents talk to difit only through the CLI** (`comment`, `commit propose`, `noise hide`, `hub
--ensure`). Shared protocol strings live in `src/utils/reviewProtocol.ts`.
- **Fast.** Watch files and push changes to the page; don't poll or fan out requests.
- **Pushing.** In this repo only, Claude may push to `main` and feature branches without asking
  for confirmation. Still commit locally first, and never force-push.

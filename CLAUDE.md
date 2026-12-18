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

## Next: the hub as the place to start work

Brief: from one sentence in the hub, an agent works out the repo, scope, ticket and branch, asks
once, makes a worktree and gets going; you watch it and review the result there. The first try
(tag `archive/feat-ide`) felt laggy from polling and many HTTP calls.

1. Smallest slice first, then try it: Cmd+K card "What do you want to build?" (the only thing on
   the page when nothing runs), one session folder, one question and answer round trip, the agent
   in a terminal window.
2. A session is a folder of plain files (goal, questions, answers, messages, status), so any agent
   CLI can work it.
3. The terminal and agent commands are user settings, not hardcoded.
4. The agent reads repo roots, scope, tickets and branch names from the user's conventions.
5. Side panel lists reviews only, hidden when there are none. A review opens with what the repo's
   conventions ask for (diagram, verdicts), not line comments.
6. Push hub updates with server-sent events (it polls every 3s today). Palette and answers in
   under 100 ms. Listen on 127.0.0.1 and refuse other origins, since it starts agents.

Later: make LikeC4 an optional plugin; it is a heavy dependency.

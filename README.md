# <img src="public/logo.svg" alt="reins" height="88" />

A local review tool to stay in control while creating software with a coding agent(s).

## Install

```sh
pnpm install && pnpm build
npm link
```

Then give your agent the skills that teach it to run a review:

> (or create your own...)

```sh
npx skills add MalachiHabib/reins
```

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

- `REINS_HUB_PORT`: the hub's port (default `4960`).
- `REINS_CONFIG_DIR`: where settings and running sessions are kept (default `~/.reins`).

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).

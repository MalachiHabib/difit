# <img src="src/client/assets/logo.svg" alt="reins" height="88" />

A local review tool to stay in control while creating software with a coding agent(s).

## Install

reins runs on [Bun](https://bun.sh) 1.5 or later.

```sh
bun install && bun run build
bun link
```

Then give your agent the skills that teach it to run a review:

> (or create your own...)

```sh
bunx skills add MalachiHabib/reins
```

## Build

```sh
mise install
git checkout main && git pull
bun install && bun run build
```

This builds to `dist/reins`, which the global `reins` command links to, whatever folder you run
it from.

To run while developing, run `bun dev`.

## Settings

- `REINS_HUB_PORT`: the port reins runs on (default `4960`).
- `REINS_CONFIG_DIR`: where settings are kept (default `~/.reins`).

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).

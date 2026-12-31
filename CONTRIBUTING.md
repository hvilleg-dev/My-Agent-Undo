# Contributing

**English** · [Español](CONTRIBUTING.es.md)

Thanks for helping! Issues and pull requests in English or Spanish are welcome. By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

```bash
git clone https://github.com/hvilleg-dev/My-Agent-Undo.git
cd My-Agent-Undo
npm install        # also builds dist/
npm test
npm run lint
```

Tests create temporary git repositories, so they need `git` on your `PATH`.

## Good first contributions

- **A new agent.** `npm run new:adapter <agent-id> "Display Name"` creates `src/agents/<id>.ts`, a payload fixture and a test. Fill in the TODOs from the agent's hook docs, register the adapter in `src/agents/index.ts`, and (optionally) teach `init` to write its config in `src/install/index.ts`.
- **A fixture from a newer agent version.** Agents change their hook payloads. Add the new payload under `test/fixtures/<agent>/` (keep the old one) with a test.
- See [docs/good-first-issues.md](docs/good-first-issues.md) for more.

## Rules of the road

- **Never block the agent.** A hook must exit 0 and print only what lets the agent carry on. It must never approve a permission on the person's behalf.
- **Never touch the person's history.** No changes to `HEAD`, branches, the real index, the stash or ignored files.
- **Nothing leaves the machine.** No network calls, no telemetry.
- **No copyleft dependencies** (GPL, AGPL, LGPL, SSPL). CI checks this with `npm run check:licenses`. Runtime dependencies: please ask first; today there are none.
- Add a line to `CHANGELOG.md` under "Unreleased".
- If you change `README.md` or another document that has a Spanish version (`*.es.md`), update both, or say in the pull request that the Spanish one still needs it.
- Keep messages to people short and plain.

## Releases

[SemVer](https://semver.org). Until 1.0, minor versions may change the CLI. See `CHANGELOG.md` and [docs/RELEASING.md](docs/RELEASING.md).

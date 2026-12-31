# Security

**English** · [Español](SECURITY.es.md)

Please report security problems privately through [GitHub security advisories](https://github.com/hvilleg-dev/My-Agent-Undo/security/advisories/new), not in public issues. Include what you ran, what happened and, if you can, a small folder or script that shows it.

## Supported versions

Fixes go into the newest release. Until 1.0, please upgrade to the latest version before reporting.

## What My-Agent-Undo does with your files

- Snapshots are stored only on your disk, inside your project's git directory (or `.my-agent-undo/` in folders that are not repositories).
- It makes no network calls and has no telemetry.
- Files ignored by `.gitignore` (for example `.env`) are never read into snapshots.
- Prompt labels (the first 60 characters of a prompt) are stored with snapshots; turn them off with `"recordPrompts": false`.
- Hooks never answer permission questions for you: they only take snapshots and let the agent continue.

If you `git push --mirror` or copy the `.git` folder, the snapshot ref goes with it. Run `my-agent-undo clear --yes` first if that matters to you.

# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com) and the project uses [SemVer](https://semver.org).

## Unreleased

- README: banner, a "how it works" diagram and terminal screenshots from a real run (English and Spanish), in place of the animated SVG.

## 0.1.1 - 2026-12-31

- The guard that refuses to snapshot your home folder or a drive root now compares paths the way the system does: ignoring letter case on Windows and macOS, trailing separators and symlinks. Before, `c:\users\me` slipped past a home of `C:\Users\Me`.
- `init` warns when `my-agent-undo` (or the `--command` you gave) is not on your `PATH`, since the agents could not run the hooks.
- `uninstall` says "no My-Agent-Undo hooks in" for a config file that had none, instead of "already up to date".
- Windows: linked worktrees are found by their `commondir` file, and snapshots keep line endings byte for byte whatever `core.autocrlf` says.
- Docs: Spanish versions of the README, CONTRIBUTING, SECURITY, ARCHITECTURE and agent docs (`*.es.md`), release steps in `docs/RELEASING.md`, a code of conduct, an animated terminal demo and a comparison with git and built-in checkpoints.

## 0.1.0 - 2026-12-22

First version.

- Snapshots of the working folder (tracked and untracked files, minus ignored ones) at the start and end of each agent turn, behind one hidden ref (`refs/my-agent-undo/catalog`). Commits, branches, the index and the stash are never changed.
- `list`, `diff`, `undo`, `redo`, `restore` (whole folder or some paths, with `--dry-run`), `snap`, `status`, `gc`, `clear`.
- Every restore first saves the current files, so it can be undone.
- Hooks and `init`/`uninstall` for Claude Code, OpenAI Codex CLI, Gemini CLI and Cursor, with optional per-tool snapshots and a user-wide scope.
- Private store for folders that are not git repositories; separate lists for linked worktrees.
- Settings file `.my-agent-undo.json`: `keep`, `keepDays`, `maxFileSizeMB`, `recordPrompts`, `exclude`.
- `npm run new:adapter` to scaffold support for another agent.

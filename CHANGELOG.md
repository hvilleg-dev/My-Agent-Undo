# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com) and the project uses [SemVer](https://semver.org).

## Unreleased

## 0.1.0 - 2026-12-22

First version.

- Snapshots of the working folder (tracked and untracked files, minus ignored ones) at the start and end of each agent turn, behind one hidden ref (`refs/my-agent-undo/catalog`). Commits, branches, the index and the stash are never changed.
- `list`, `diff`, `undo`, `redo`, `restore` (whole folder or some paths, with `--dry-run`), `snap`, `status`, `gc`, `clear`.
- Every restore first saves the current files, so it can be undone.
- Hooks and `init`/`uninstall` for Claude Code, OpenAI Codex CLI, Gemini CLI and Cursor, with optional per-tool snapshots and a user-wide scope.
- Private store for folders that are not git repositories; separate lists for linked worktrees.
- Settings file `.my-agent-undo.json`: `keep`, `keepDays`, `maxFileSizeMB`, `recordPrompts`, `exclude`.
- `npm run new:adapter` to scaffold support for another agent.

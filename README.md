# My-Agent-Undo

**English** · [Español](README.es.md)

<p align="center"><img src="docs/assets/banner.png" alt="My-Agent-Undo: per-turn undo and redo for AI coding agents, untracked files included" width="820"></p>

**Per-turn undo and redo for AI coding agents, untracked files included.**
Works with Claude Code, OpenAI Codex CLI, Gemini CLI and Cursor.

[![CI](https://github.com/hvilleg-dev/My-Agent-Undo/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/My-Agent-Undo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/node-%3E%3D20-339933)
![No telemetry](https://img.shields.io/badge/telemetry-none-brightgreen)

When an agent breaks something, getting back is hard: `git checkout` only knows what you committed, the agent's shell commands left no trace, and the new files it created are not tracked at all. My-Agent-Undo takes a snapshot of your working files every time an agent turn starts and ends, without touching your commits, branches or staging area. Then one command takes you back.

<p align="center"><img src="docs/assets/how-it-works.png" alt="Diagram: a snapshot is taken before and after each agent turn; my-agent-undo undo goes back to the snapshot before the turn and redo goes forward again" width="820"></p>

## See it in action

**1. Set it up once in your project.**

<img src="docs/assets/screenshot-init.png" alt="Terminal: my-agent-undo init adds the UserPromptSubmit and Stop hooks to .claude/settings.local.json" width="820">

**2. After the agent works, see each turn and what it changed.**

<img src="docs/assets/screenshot-list.png" alt="Terminal: my-agent-undo list shows the snapshot before and after a turn, and diff --stat shows three files changed" width="820">

**3. One command undoes the whole turn, new files included. Another brings it back.**

<img src="docs/assets/screenshot-undo-redo.png" alt="Terminal: my-agent-undo undo restores legacy.ts, reverts login.ts and removes session-v2.ts; redo does the opposite" width="820">

## Why not git or the agent's own checkpoints?

| | `git stash` / `checkout` | An agent's built-in checkpoints | My-Agent-Undo |
| --- | --- | --- | --- |
| Files the agent created (untracked) | Only if you remember `-u` | Usually only files its edit tool touched | Yes |
| Changes made by shell commands (`sed`, scripts, codegen) | Yes, if committed or stashed | Often not tracked | Yes |
| Taken automatically on every turn | No | Yes | Yes |
| Same history across agents | Yes | No, one agent only | Yes |
| Touches your commits, branches or index | Yes | No | No |
| Undo the undo | Not easily | Varies | Yes, every restore is saved first |

It does not replace commits. It is the safety net for the minutes between them.

## Install

```bash
npm install -g my-agent-undo
```

Until the npm release, install it from a clone: `npm install && npm run build && npm link`.
Needs Node.js 20+ and git 2.25+ (git is used as the storage engine, even in folders that are not repositories).

## Quick start

In your project folder:

```bash
my-agent-undo init --agent claude-code      # or codex, gemini-cli, cursor, a comma list, or all
```

Without `--agent`, `init` sets up every agent that already has a config folder in the project (`.claude`, `.codex`, `.gemini`, `.cursor`). From now on each agent turn leaves two snapshots: one before the agent starts and one after it stops.

| Command | What it does |
| --- | --- |
| `my-agent-undo list` | Snapshots, newest first. `→` marks where your files are now. |
| `my-agent-undo diff [n] [m]` | What changed between snapshot `n` and your files now (or snapshot `m`). `--stat` for a summary. |
| `my-agent-undo undo [steps]` | Go back to before the agent's last change. |
| `my-agent-undo redo [steps]` | Go forward again. |
| `my-agent-undo restore <n> [-- paths]` | Make your files (or just some paths) match snapshot `n`. `--dry-run` to preview. |
| `my-agent-undo snap [label]` | Take a snapshot by hand, e.g. before you try something risky yourself. |
| `my-agent-undo status` | Where snapshots are stored, how many, current settings. |
| `my-agent-undo gc` / `clear --yes` | Drop old snapshots / all of them. |
| `my-agent-undo uninstall` | Remove the hooks (your own hooks stay). |

`<n>` is a number from `list` (1 = newest) or a snapshot id. `agent-undo` works as a shorter alias.

**Every restore can be undone.** Before changing any file, My-Agent-Undo saves your current files as a snapshot if they are not saved already, so `redo` (or `restore`) brings them back.

## How it works

- **Snapshots are git trees.** A temporary index (a copy of yours, so it is fast) records every tracked and untracked file that `.gitignore` does not exclude. Your real index, `HEAD`, branches and stash are never changed.
- **One hidden ref holds them all:** `refs/my-agent-undo/catalog` points to a single commit whose tree has one folder per snapshot. `git log --all` and git GUIs show one entry, not hundreds, and a normal `git push` never sends it (it is not a branch or a tag). To hide even that entry: `git log --all --exclude='refs/my-agent-undo/*'`.
- **Restoring** writes the snapshot's files through a temporary index and deletes files the snapshot does not have. Ignored files (`.env`, `node_modules`, build output) are never touched.
- **Folders that are not git repositories** get a private store in `.my-agent-undo/` (with `node_modules/`, `.venv/` and similar left out). It refuses to snapshot your home folder or a drive root.
- **Linked worktrees** each get their own list.
- Snapshots only cost disk space for content that actually changed: git stores identical files once.

## Agents

| Agent | Config written by `init` | Turn start | Turn end | `--per-tool` |
| --- | --- | --- | --- | --- |
| Claude Code | `.claude/settings.local.json` (`--shared` for `settings.json`) | `UserPromptSubmit` | `Stop` | `PreToolUse` for Bash, PowerShell, Edit, Write, MultiEdit, NotebookEdit |
| OpenAI Codex CLI | `.codex/hooks.json` | `UserPromptSubmit` | `Stop` | `PreToolUse` for shell and `apply_patch` |
| Gemini CLI | `.gemini/settings.json` | `BeforeAgent` | `AfterAgent` | `BeforeTool` for shell and file writes |
| Cursor | `.cursor/hooks.json` | `beforeSubmitPrompt` | `stop` | `afterFileEdit` |

- `--per-tool` adds a snapshot before each tool that changes files (after each edit in Cursor), for finer steps. It costs a little time on each tool call.
- `--scope user` installs the hooks for every project (`~/.claude/settings.json`, `~/.codex/hooks.json`, and so on). User-wide hooks only snapshot git repositories.
- `--command "<cmd>"` if `my-agent-undo` is not on your `PATH` (for example `--command "npx --no-install my-agent-undo"`).
- **Codex** runs new project hooks only after you trust them: open Codex in the project and run `/hooks`.
- The hooks never block or change what the agent does: they print nothing (or the agent's "carry on" reply) and always exit with code 0. Problems are written to `my-agent-undo/hook.log` inside the git directory.

Details and the docs each adapter was checked against: [docs/agents.md](docs/agents.md).

## Settings

Optional `.my-agent-undo.json` at the top of the project:

```json
{
  "keep": 200,
  "keepDays": 30,
  "maxFileSizeMB": 20,
  "recordPrompts": true,
  "exclude": ["logs/**", "*.sqlite"]
}
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `keep` | 200 | Snapshots kept; older ones are dropped automatically. |
| `keepDays` | 30 | `gc` drops snapshots older than this (the newest always stays). |
| `maxFileSizeMB` | 20 | Untracked files bigger than this are left out (0 = no limit). |
| `recordPrompts` | true | Keep the first 60 characters of each prompt as the snapshot's label. |
| `exclude` | `[]` | Extra glob patterns to leave out, on top of `.gitignore`. |

Environment variables: `MY_AGENT_UNDO_NO_PROMPTS=1`, `MY_AGENT_UNDO_KEEP`, `MY_AGENT_UNDO_MAX_FILE_MB`.

## Privacy

Everything stays on your disk, inside your project's `.git` folder (or `.my-agent-undo/`). Nothing is sent to the model, to the network or to anyone. There is no telemetry. Prompt labels are local too, and `recordPrompts: false` turns them off.

## Limits

- Ignored files are neither saved nor restored. That protects `.env` and `node_modules`, but it also means a deleted ignored file cannot be brought back.
- Submodules are recorded as a commit pointer; their contents are not restored.
- Git LFS files go through your LFS filters like a normal `git add`.
- Untracked files over `maxFileSizeMB` are skipped (`snap` tells you which).
- Undo works on files. It cannot undo what a command did outside the project (a database migration, a package published, a deleted cloud resource).

## Library

```ts
import { openStore, takeSnapshot, listSnapshots, undo } from 'my-agent-undo';

const store = await openStore(process.cwd(), { create: true });
await takeSnapshot(store, { kind: 'manual', label: 'before my experiment' });
console.log(await listSnapshots(store));
await undo(store);
```

## FAQ

**Does it slow the agent down?** Each snapshot is one `git add` into a temporary index that starts from a copy of yours, so in most projects it takes a fraction of a second. Nothing changes for the model or the prompt.

**Where do the snapshots go when I push?** Nowhere: they live behind a hidden ref that `git push` never sends. Only `git push --mirror` or copying the `.git` folder takes them along.

**Can it undo my own edits too?** Yes. If you changed files after the last snapshot, the first `undo` saves them and puts them aside, so `redo` brings them back. `snap` lets you save a point by hand at any time.

**How do I remove it?** `my-agent-undo uninstall` takes its hooks out of each agent's config (your own hooks stay), and `my-agent-undo clear --yes` deletes the snapshots.

**The hooks do nothing.** Check that `my-agent-undo` is on the `PATH` the agent sees (`init` warns you when it is not), and look at `.git/my-agent-undo/hook.log`. In Codex, approve the hooks with `/hooks` first.

## Contributing

Contributions are welcome, and adding an agent is a good first one: `npm run new:adapter <agent-id>` scaffolds the adapter, a fixture and a test. See [CONTRIBUTING.md](CONTRIBUTING.md), [ARCHITECTURE.md](ARCHITECTURE.md) and the [good first issues](docs/good-first-issues.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security problems as [SECURITY.md](SECURITY.md) explains.

Issues and pull requests in Spanish are welcome too.

## License

[MIT](LICENSE)

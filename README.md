# My-Agent-Undo

**Per-turn undo and redo for AI coding agents, untracked files included.**
Works with Claude Code, OpenAI Codex CLI, Gemini CLI and Cursor.

[![CI](https://github.com/hvilleg-dev/My-Agent-Undo/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/My-Agent-Undo/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

> 🇪🇸 **Español:** deshace, turno por turno, lo que hizo un agente de IA en tu código. [Ver la sección en español](#español).

When an agent breaks something, getting back is hard: `git checkout` only knows what you committed, the agent's shell commands left no trace, and the new files it created are not tracked at all. My-Agent-Undo takes a snapshot of your working files every time an agent turn starts and ends, without touching your commits, branches or staging area. Then one command takes you back.

```text
$ my-agent-undo list
→ 1  12s ago   claude-code  after turn  [1797945709261-6063]
  2  3m ago    claude-code  before turn: Refactor the login flow  [1797945709034-b6fc]
  3  9m ago    claude-code  after turn  [1797945702210-91ce]

$ my-agent-undo undo
Went back to snapshot 1797945709034-b6fc (before turn: Refactor the login flow, 3m ago).
  changed      src/auth/login.ts
  removed      src/auth/session-v2.ts
  restored     src/auth/legacy.ts

$ my-agent-undo redo      # changed your mind? go forward again
```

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

## Contributing

Contributions are welcome, and adding an agent is a good first one: `npm run new:adapter <agent-id>` scaffolds the adapter, a fixture and a test. See [CONTRIBUTING.md](CONTRIBUTING.md) and [ARCHITECTURE.md](ARCHITECTURE.md).

## License

[MIT](LICENSE)

---

## Español

**My-Agent-Undo deshace, turno por turno, lo que hizo un agente de IA en tu código**, incluidos los archivos nuevos que git todavía no sigue. Funciona con Claude Code, Codex, Gemini CLI y Cursor.

Cada vez que el agente empieza y termina un turno, guarda una foto de tus archivos sin tocar tus commits, ramas ni el área de preparación (staging). Si el agente rompe algo, vuelves atrás con un comando.

```bash
npm install -g my-agent-undo
my-agent-undo init --agent claude-code   # o codex, gemini-cli, cursor, all
my-agent-undo list                       # ver las fotos, la más reciente primero
my-agent-undo undo                       # volver a antes del último cambio del agente
my-agent-undo redo                       # volver a avanzar
my-agent-undo diff 2                     # qué cambió desde la foto 2
my-agent-undo restore 3 -- src/app.ts    # restaurar solo un archivo
```

- **Toda restauración se puede deshacer:** antes de cambiar algo, guarda tus archivos actuales.
- **No toca** tus commits, ramas, el staging ni los archivos ignorados (`.env`, `node_modules`).
- **Privado:** todo queda en tu disco, dentro de `.git`. No envía nada al modelo ni a internet, y no tiene telemetría.
- **Configuración** opcional en `.my-agent-undo.json` (cuántas fotos guardar, tamaño máximo de archivo, patrones a excluir).
- **¿Quieres aportar?** Agregar un agente nuevo es una buena primera contribución: `npm run new:adapter <id>`. Las issues y PR en español son bienvenidas.

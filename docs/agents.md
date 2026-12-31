# Agents

**English** · [Español](agents.es.md)

What My-Agent-Undo writes for each agent, the docs it was checked against, and known limits. Formats change often: if something here is out of date, please open an issue with a link to the new docs.

## Claude Code

- Docs checked: hooks reference, December 2026 (v2.1.x).
- `init` writes `.claude/settings.local.json` (personal, not shared with your team). `--shared` writes `.claude/settings.json`; `--scope user` writes `~/.claude/settings.json`.
- Events: `UserPromptSubmit` (turn start, label = start of the prompt), `Stop` (turn end), and with `--per-tool` `PreToolUse` with matcher `Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit`.
- Reply: nothing on stdout, exit 0. (On `UserPromptSubmit`, any text would be added to the prompt, so the hook stays silent.)

## OpenAI Codex CLI

- Docs checked: Codex hooks docs, December 2026.
- `init` writes `.codex/hooks.json` (`--scope user`: `$CODEX_HOME/hooks.json`, default `~/.codex/hooks.json`). `timeout` is in seconds.
- Events: `UserPromptSubmit`, `Stop`, and with `--per-tool` `PreToolUse` with matcher `Bash|apply_patch|shell|exec_command|local_shell|unified_exec`.
- Codex runs project hooks only in trusted projects, and new or changed hooks only after you approve them with `/hooks`.
- Reply: nothing on stdout, exit 0.

## Gemini CLI

- Docs checked: geminicli.com hooks reference, December 2026.
- `init` writes `.gemini/settings.json` (`--scope user`: `~/.gemini/settings.json`). `timeout` is in milliseconds.
- Events: `BeforeAgent`, `AfterAgent`, and with `--per-tool` `BeforeTool` with matcher `run_shell_command|write_file|replace|edit`.
- Reply: `{}` (stdout must be JSON). The hook never sends `decision: deny`, which on `AfterAgent` would make Gemini retry the turn.

## Cursor

- Docs checked: `hooks.json` version 1, December 2026 (Cursor's docs now redirect to docs.grok.com; the `.cursor/` files are unchanged).
- `init` writes `.cursor/hooks.json` (`--scope user`: `~/.cursor/hooks.json`).
- Events: `beforeSubmitPrompt`, `stop`, and with `--per-tool` `afterFileEdit` (a snapshot after each edit, since Cursor has no "before edit" event that is not a permission hook).
- Reply: `{"continue":true}` for `beforeSubmitPrompt`, `{}` otherwise. My-Agent-Undo never registers permission hooks in Cursor, so it can never approve a command for you.

## Not supported yet

Windsurf, Cline, Roo Code, Aider, GitHub Copilot CLI, Amp. Each is a good first adapter: `npm run new:adapter <id>`.

# Agentes

[English](agents.md) · **Español**

Qué escribe My-Agent-Undo para cada agente, con qué documentación se comprobó y sus límites conocidos. Estos formatos cambian seguido: si algo aquí quedó desactualizado, abre una issue con el enlace a la documentación nueva.

## Claude Code

- Documentación revisada: referencia de hooks, diciembre de 2026 (v2.1.x).
- `init` escribe `.claude/settings.local.json` (personal, no se comparte con tu equipo). `--shared` escribe `.claude/settings.json`; `--scope user` escribe `~/.claude/settings.json`.
- Eventos: `UserPromptSubmit` (inicio del turno, etiqueta = inicio de la instrucción), `Stop` (fin del turno) y, con `--per-tool`, `PreToolUse` con el matcher `Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit`.
- Respuesta: nada por stdout y código 0. (En `UserPromptSubmit`, cualquier texto se añadiría a la instrucción, por eso el hook no imprime nada.)

## OpenAI Codex CLI

- Documentación revisada: documentación de hooks de Codex, diciembre de 2026.
- `init` escribe `.codex/hooks.json` (`--scope user`: `$CODEX_HOME/hooks.json`, por defecto `~/.codex/hooks.json`). `timeout` va en segundos.
- Eventos: `UserPromptSubmit`, `Stop` y, con `--per-tool`, `PreToolUse` con el matcher `Bash|apply_patch|shell|exec_command|local_shell|unified_exec`.
- Codex ejecuta hooks del proyecto solo en proyectos de confianza, y los hooks nuevos o cambiados solo después de que los apruebes con `/hooks`.
- Respuesta: nada por stdout y código 0.

## Gemini CLI

- Documentación revisada: referencia de hooks de geminicli.com, diciembre de 2026.
- `init` escribe `.gemini/settings.json` (`--scope user`: `~/.gemini/settings.json`). `timeout` va en milisegundos.
- Eventos: `BeforeAgent`, `AfterAgent` y, con `--per-tool`, `BeforeTool` con el matcher `run_shell_command|write_file|replace|edit`.
- Respuesta: `{}` (stdout debe ser JSON). El hook nunca envía `decision: deny`, que en `AfterAgent` haría que Gemini repita el turno.

## Cursor

- Documentación revisada: `hooks.json` versión 1, diciembre de 2026 (la documentación de Cursor ahora redirige a docs.grok.com; los archivos de `.cursor/` no cambiaron).
- `init` escribe `.cursor/hooks.json` (`--scope user`: `~/.cursor/hooks.json`).
- Eventos: `beforeSubmitPrompt`, `stop` y, con `--per-tool`, `afterFileEdit` (una foto después de cada edición, porque Cursor no tiene un evento "antes de editar" que no sea un hook de permisos).
- Respuesta: `{"continue":true}` para `beforeSubmitPrompt`, `{}` en los demás. My-Agent-Undo nunca registra hooks de permisos en Cursor, así que nunca puede aprobar un comando por ti.

## Todavía no soportados

Windsurf, Cline, Roo Code, Aider, GitHub Copilot CLI, Amp. Cada uno es un buen primer adaptador: `npm run new:adapter <id>`.

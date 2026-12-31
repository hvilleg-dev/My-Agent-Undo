# Releasing and publishing

**English** · [Español](RELEASING.es.md)

Steps for the maintainer, with the text ready to copy.

## Repository description

Paste it in the repository's front page, gear next to **About**:

```
Per-turn undo and redo for AI coding agents (Claude Code, Codex CLI, Gemini CLI, Cursor), untracked files included. · Deshacer y rehacer, turno por turno, lo que hizo un agente de IA en tu código.
```

## Topics

Same place, **Topics** field (paste them separated by spaces):

```
undo ai-agents claude-code codex-cli gemini-cli cursor coding-agents checkpoints snapshot git hooks developer-tools cli typescript deshacer agentes-ia herramientas-desarrollo
```

## Before making it public

1. **Settings > General > Social preview:** upload `.github/social-preview.png`.
2. **Settings > General > Danger Zone > Change visibility:** make it public.
3. **Settings > Advanced Security (or Code security):** turn on **Private vulnerability reporting**. `SECURITY.md` and the code of conduct send reports there.

## A new version

1. Move the "Unreleased" lines in `CHANGELOG.md` under a new version and date, and set the same version in `package.json` (`npm version <x.y.z> --no-git-tag-version`).
2. Merge that to `main` through a pull request with CI green.
3. **Releases > Draft a new release:** tag `v<x.y.z>` on `main`, title `v<x.y.z>`, and paste that version's lines from `CHANGELOG.md`.
4. Optional, when you decide: `npm publish` from a clean clone of the tag (`npm ci && npm test` first). Until then, the README tells people to install from a clone.

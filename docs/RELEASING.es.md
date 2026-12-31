# Publicar versiones

[English](RELEASING.md) · **Español**

Pasos para quien mantiene el proyecto, con el texto listo para copiar.

## Descripción del repositorio

Pégala en la portada del repositorio, en el engranaje junto a **About**:

```
Per-turn undo and redo for AI coding agents (Claude Code, Codex CLI, Gemini CLI, Cursor), untracked files included. · Deshacer y rehacer, turno por turno, lo que hizo un agente de IA en tu código.
```

## Temas (topics)

En el mismo lugar, campo **Topics** (pégalos separados por espacios):

```
undo ai-agents claude-code codex-cli gemini-cli cursor coding-agents checkpoints snapshot git hooks developer-tools cli typescript deshacer agentes-ia herramientas-desarrollo
```

## Antes de hacerlo público

1. **Settings > General > Social preview:** sube `.github/social-preview.png`.
2. **Settings > General > Danger Zone > Change visibility:** hazlo público.
3. **Settings > Advanced Security (o Code security):** activa **Private vulnerability reporting**. `SECURITY.md` y el código de conducta envían los reportes ahí.

## Una versión nueva

1. Pasa las líneas de "Unreleased" de `CHANGELOG.md` a una versión nueva con su fecha, y pon la misma versión en `package.json` (`npm version <x.y.z> --no-git-tag-version`).
2. Llévalo a `main` con un pull request y la CI en verde.
3. **Releases > Draft a new release:** etiqueta `v<x.y.z>` sobre `main`, título `v<x.y.z>`, y pega las líneas de esa versión de `CHANGELOG.md`.
4. Opcional, cuando lo decidas: `npm publish` desde una copia limpia de la etiqueta (antes `npm ci && npm test`). Mientras tanto, el README indica instalar desde una copia del repositorio.

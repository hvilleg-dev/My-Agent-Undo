# My-Agent-Undo

[English](README.md) · **Español**

<p align="center"><img src="docs/assets/banner.png" alt="My-Agent-Undo: deshacer y rehacer por turno lo que hizo un agente de IA, incluidos los archivos nuevos" width="820"></p>

**Deshacer y rehacer turno por turno lo que hizo un agente de IA en tu código, incluidos los archivos nuevos.**
Funciona con Claude Code, OpenAI Codex CLI, Gemini CLI y Cursor.

[![CI](https://github.com/hvilleg-dev/My-Agent-Undo/actions/workflows/ci.yml/badge.svg)](https://github.com/hvilleg-dev/My-Agent-Undo/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/node-%3E%3D20-339933)
![Sin telemetría](https://img.shields.io/badge/telemetr%C3%ADa-ninguna-brightgreen)

Cuando un agente rompe algo, volver atrás cuesta: `git checkout` solo conoce lo que ya guardaste en un commit, los comandos que el agente corrió en la terminal no dejan rastro y los archivos nuevos que creó ni siquiera están en git. My-Agent-Undo guarda una foto (snapshot) de tus archivos cada vez que un turno del agente empieza y termina, sin tocar tus commits, ramas ni el área de preparación (staging). Después, un solo comando te lleva de vuelta.

<p align="center"><img src="docs/assets/how-it-works.es.png" alt="Diagrama: se toma una foto antes y después de cada turno del agente; my-agent-undo undo vuelve a la foto de antes del turno y redo vuelve a avanzar" width="820"></p>

## Así se ve

**1. Lo configuras una vez en tu proyecto.**

<img src="docs/assets/screenshot-init.png" alt="Terminal: my-agent-undo init añade los hooks UserPromptSubmit y Stop a .claude/settings.local.json" width="820">

**2. Después de que el agente trabaja, ves cada turno y qué cambió.**

<img src="docs/assets/screenshot-list.png" alt="Terminal: my-agent-undo list muestra la foto de antes y de después de un turno, y diff --stat muestra tres archivos cambiados" width="820">

**3. Un comando deshace todo el turno, incluidos los archivos nuevos. Otro lo vuelve a aplicar.**

<img src="docs/assets/screenshot-undo-redo.png" alt="Terminal: my-agent-undo undo restaura legacy.ts, revierte login.ts y borra session-v2.ts; redo hace lo contrario" width="820">

## ¿Por qué no basta con git o con los puntos de control del agente?

| | `git stash` / `checkout` | Puntos de control propios de un agente | My-Agent-Undo |
| --- | --- | --- | --- |
| Archivos que creó el agente (sin seguimiento en git) | Solo si recuerdas usar `-u` | Por lo general solo los que tocó su herramienta de edición | Sí |
| Cambios hechos con comandos (`sed`, scripts, generadores de código) | Sí, si hiciste commit o stash | Muchas veces no se registran | Sí |
| Se guardan solos en cada turno | No | Sí | Sí |
| Un mismo historial para varios agentes | Sí | No, solo para ese agente | Sí |
| Toca tus commits, ramas o el índice | Sí | No | No |
| Deshacer lo deshecho | No es fácil | Depende | Sí, cada restauración guarda antes tus archivos |

No reemplaza a los commits. Es la red de seguridad para los minutos que pasan entre uno y otro.

## Instalación

```bash
npm install -g my-agent-undo
```

Mientras no esté publicado en npm, instálalo desde una copia del repositorio: `npm install && npm run build && npm link`.
Necesita Node.js 20 o superior y git 2.25 o superior (git es el motor de almacenamiento, incluso en carpetas que no son repositorios).

## Primeros pasos

En la carpeta de tu proyecto:

```bash
my-agent-undo init --agent claude-code      # o codex, gemini-cli, cursor, varios separados por comas, o all
```

Sin `--agent`, `init` configura cada agente que ya tiene su carpeta de configuración en el proyecto (`.claude`, `.codex`, `.gemini`, `.cursor`). Desde ese momento, cada turno del agente deja dos fotos: una antes de que empiece y otra cuando termina.

| Comando | Qué hace |
| --- | --- |
| `my-agent-undo list` | Las fotos, de la más reciente a la más antigua. `→` marca dónde están tus archivos ahora. |
| `my-agent-undo diff [n] [m]` | Qué cambió entre la foto `n` y tus archivos actuales (o la foto `m`). `--stat` para un resumen. |
| `my-agent-undo undo [pasos]` | Volver a antes del último cambio del agente. |
| `my-agent-undo redo [pasos]` | Volver a avanzar. |
| `my-agent-undo restore <n> [-- rutas]` | Dejar tus archivos (o solo algunas rutas) como en la foto `n`. `--dry-run` para ver antes qué cambiaría. |
| `my-agent-undo snap [etiqueta]` | Tomar una foto a mano, por ejemplo antes de probar algo arriesgado tú mismo. |
| `my-agent-undo status` | Dónde se guardan las fotos, cuántas hay y la configuración actual. |
| `my-agent-undo gc` / `clear --yes` | Borrar las fotos antiguas / todas. |
| `my-agent-undo uninstall` | Quitar los hooks (los tuyos se quedan). |

`<n>` es un número de `list` (1 = la más reciente) o el id de una foto. `agent-undo` funciona como alias más corto.

**Toda restauración se puede deshacer.** Antes de cambiar cualquier archivo, My-Agent-Undo guarda tus archivos actuales como una foto si aún no estaban guardados, así que `redo` (o `restore`) los trae de vuelta.

## Cómo funciona

- **Cada foto es un árbol de git.** Un índice temporal (copia del tuyo, para que sea rápido) registra todos los archivos, con o sin seguimiento, que `.gitignore` no excluye. Tu índice real, `HEAD`, tus ramas y tu stash nunca cambian.
- **Una sola referencia oculta las guarda todas:** `refs/my-agent-undo/catalog` apunta a un único commit cuyo árbol tiene una carpeta por foto. `git log --all` y los programas gráficos de git muestran una entrada, no cientos, y un `git push` normal nunca la envía (no es una rama ni una etiqueta). Para ocultar incluso esa entrada: `git log --all --exclude='refs/my-agent-undo/*'`.
- **Restaurar** escribe los archivos de la foto mediante un índice temporal y borra los archivos que la foto no tiene. Los archivos ignorados (`.env`, `node_modules`, carpetas de compilación) nunca se tocan.
- **Las carpetas que no son repositorios de git** reciben un almacén privado en `.my-agent-undo/` (sin `node_modules/`, `.venv/` y similares). Se niega a fotografiar tu carpeta personal o la raíz de un disco.
- **Cada worktree vinculado** tiene su propia lista.
- Las fotos solo ocupan espacio por el contenido que de verdad cambió: git guarda una sola vez los archivos idénticos.

## Agentes

| Agente | Configuración que escribe `init` | Inicio del turno | Fin del turno | `--per-tool` |
| --- | --- | --- | --- | --- |
| Claude Code | `.claude/settings.local.json` (`--shared` para `settings.json`) | `UserPromptSubmit` | `Stop` | `PreToolUse` para Bash, PowerShell, Edit, Write, MultiEdit, NotebookEdit |
| OpenAI Codex CLI | `.codex/hooks.json` | `UserPromptSubmit` | `Stop` | `PreToolUse` para la terminal y `apply_patch` |
| Gemini CLI | `.gemini/settings.json` | `BeforeAgent` | `AfterAgent` | `BeforeTool` para la terminal y la escritura de archivos |
| Cursor | `.cursor/hooks.json` | `beforeSubmitPrompt` | `stop` | `afterFileEdit` |

- `--per-tool` añade una foto antes de cada herramienta que cambia archivos (después de cada edición en Cursor), para pasos más finos. Cuesta un poco de tiempo en cada llamada a una herramienta.
- `--scope user` instala los hooks para todos tus proyectos (`~/.claude/settings.json`, `~/.codex/hooks.json`, etc.). Los hooks de usuario solo fotografían repositorios de git.
- `--command "<cmd>"` si `my-agent-undo` no está en tu `PATH` (por ejemplo `--command "npx --no-install my-agent-undo"`).
- **Codex** solo ejecuta hooks nuevos del proyecto después de que los apruebes: abre Codex en el proyecto y usa `/hooks`.
- Los hooks nunca bloquean ni cambian lo que hace el agente: no imprimen nada (o solo la respuesta de "continúa" que espera el agente) y siempre terminan con código 0. Los problemas se anotan en `my-agent-undo/hook.log`, dentro de la carpeta de git.

Detalles y la documentación con la que se comprobó cada adaptador: [docs/agents.es.md](docs/agents.es.md).

## Configuración

Archivo opcional `.my-agent-undo.json` en la raíz del proyecto:

```json
{
  "keep": 200,
  "keepDays": 30,
  "maxFileSizeMB": 20,
  "recordPrompts": true,
  "exclude": ["logs/**", "*.sqlite"]
}
```

| Opción | Por defecto | Significado |
| --- | --- | --- |
| `keep` | 200 | Fotos que se conservan; las más antiguas se borran solas. |
| `keepDays` | 30 | `gc` borra las fotos con más días que este número (la más reciente siempre se queda). |
| `maxFileSizeMB` | 20 | Los archivos sin seguimiento más grandes que esto se dejan fuera (0 = sin límite). |
| `recordPrompts` | true | Guarda los primeros 60 caracteres de cada instrucción (prompt) como etiqueta de la foto. |
| `exclude` | `[]` | Patrones glob extra que se dejan fuera, además de `.gitignore`. |

Variables de entorno: `MY_AGENT_UNDO_NO_PROMPTS=1`, `MY_AGENT_UNDO_KEEP`, `MY_AGENT_UNDO_MAX_FILE_MB`.

## Privacidad

Todo se queda en tu disco, dentro de la carpeta `.git` de tu proyecto (o en `.my-agent-undo/`). No se envía nada al modelo, a internet ni a nadie. No hay telemetría. Las etiquetas de las instrucciones también son locales, y `recordPrompts: false` las desactiva.

## Límites

- Los archivos ignorados no se guardan ni se restauran. Eso protege `.env` y `node_modules`, pero también significa que un archivo ignorado que se borró no se puede recuperar.
- Los submódulos se registran como un puntero a un commit; su contenido no se restaura.
- Los archivos de Git LFS pasan por tus filtros de LFS como en un `git add` normal.
- Los archivos sin seguimiento más grandes que `maxFileSizeMB` se omiten (`snap` te dice cuáles).
- Deshacer trabaja sobre archivos. No puede deshacer lo que un comando hizo fuera del proyecto (una migración de base de datos, un paquete publicado, un recurso borrado en la nube).

## Uso como librería

```ts
import { openStore, takeSnapshot, listSnapshots, undo } from 'my-agent-undo';

const store = await openStore(process.cwd(), { create: true });
await takeSnapshot(store, { kind: 'manual', label: 'antes de mi experimento' });
console.log(await listSnapshots(store));
await undo(store);
```

## Preguntas frecuentes

**¿Hace más lento al agente?** Cada foto es un `git add` en un índice temporal que parte de una copia del tuyo, así que en la mayoría de proyectos tarda una fracción de segundo. Para el modelo y la instrucción no cambia nada.

**¿A dónde van las fotos cuando hago push?** A ningún lado: viven detrás de una referencia oculta que `git push` nunca envía. Solo `git push --mirror` o copiar la carpeta `.git` se las lleva.

**¿También deshace mis propios cambios?** Sí. Si cambiaste archivos después de la última foto, el primer `undo` los guarda y los aparta, y `redo` los trae de vuelta. Con `snap` puedes guardar un punto a mano cuando quieras.

**¿Cómo lo quito?** `my-agent-undo uninstall` saca sus hooks de la configuración de cada agente (los tuyos se quedan) y `my-agent-undo clear --yes` borra las fotos.

**Los hooks no hacen nada.** Revisa que `my-agent-undo` esté en el `PATH` que ve el agente (`init` te avisa si no lo está) y mira `.git/my-agent-undo/hook.log`. En Codex, primero aprueba los hooks con `/hooks`.

## Contribuir

Las contribuciones son bienvenidas, y añadir un agente es una buena primera contribución: `npm run new:adapter <id-del-agente>` crea el adaptador, un ejemplo de payload y una prueba. Lee [CONTRIBUTING.es.md](CONTRIBUTING.es.md), [ARCHITECTURE.es.md](ARCHITECTURE.es.md) y las [buenas primeras contribuciones](docs/good-first-issues.md). Sigue el [Código de conducta](CODE_OF_CONDUCT.es.md) y reporta los problemas de seguridad como explica [SECURITY.es.md](SECURITY.es.md).

Las issues y los pull requests en español son bienvenidos.

## Licencia

[MIT](LICENSE)

# Arquitectura

[English](ARCHITECTURE.md) · **Español**

```
hook del agente ──JSON por stdin──▶ my-agent-undo hook --agent <id>
                                 │
                 src/agents/<id>.ts   normalize(): ¿qué evento? turn-start / turn-end / before-tool / after-edit
                                 │
                 src/hook.ts          toma una foto, imprime la respuesta de "continúa" del agente, sale con 0
                                 │
                 src/store.ts         índice temporal → git add -A → write-tree → commit del catálogo → refs/my-agent-undo/catalog
```

## Módulos

| Archivo | Tarea |
| --- | --- |
| `src/git.ts` | Ejecuta git sin shell y con un entorno limpio (sin variables `GIT_*` heredadas). |
| `src/store.ts` | Encuentra dónde viven las fotos, escribe la carpeta de trabajo como un árbol y mantiene el catálogo. |
| `src/restore.ts` | Restaurar, deshacer, rehacer y gc. |
| `src/hook.ts` | Convierte una llamada de hook en una foto (si toca). Nunca lanza errores ni bloquea. |
| `src/agents/` | Un adaptador por agente: lee su payload y conoce su respuesta de "continúa". |
| `src/install/` | `init` / `uninstall`: mezcla las entradas de hooks en el archivo de configuración de cada agente. |
| `src/cli.ts` | La línea de comandos. |

## Almacenamiento

- **Un árbol por foto.** `writeWorktreeTree` copia el índice real (conservando sus fechas, para que la comprobación "racy" de git siga funcionando), ejecuta `git add -A` en la copia y luego `git write-tree`. Los archivos sin seguimiento que pasan de `maxFileSizeMB` y los globs de `exclude` se dejan fuera con pathspecs `:(exclude)`.
- **Un catálogo.** `refs/my-agent-undo/catalog` apunta a un commit sin padres cuyo árbol es `index.json` (id, hora, árbol, etiquetas) más una carpeta `s-<id>` por foto, lo que mantiene cada foto alcanzable para la recolección de basura de git. Cada cambio escribe un nuevo commit de catálogo y mueve la referencia con un `update-ref` de comparar-e-intercambiar, que se reintenta cuando varios hooks corren a la vez. Los commits de catálogo viejos quedan inalcanzables y git los limpia.
- **Los ids** son `<13 dígitos de milisegundos>-<4 hex>`, así que ordenar por id es ordenar por tiempo.
- **Cursor.** `<carpeta de git>/my-agent-undo/cursor` recuerda a dónde fue el último undo/redo/restore, para que repetir `undo` siga retrocediendo. Cualquier foto nueva de un hook lo borra.

## Restaurar

1. Escribir la carpeta actual como un árbol. Si ninguna foto tiene ese árbol, guardarlo (`pre-restore`) para que la restauración se pueda deshacer.
2. `git diff-tree --raw` entre el árbol actual y el destino.
3. Borrar los archivos que el destino no tiene y luego las carpetas que quedan vacías.
4. `read-tree` del destino en un índice temporal y `checkout-index -f` solo de las rutas que cambiaron. El índice real nunca se escribe.

## Adaptadores

Adaptados de los adaptadores de hooks del núcleo de SecretGuardian (mismo autor, MIT), recortados a lo que necesita deshacer: sin analizador de shell. Si ese núcleo se publica como paquete, estos adaptadores pueden pasar a usarlo.

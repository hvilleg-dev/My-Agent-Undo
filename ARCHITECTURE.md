# Architecture

**English** · [Español](ARCHITECTURE.es.md)

```
agent hook ──JSON on stdin──▶ my-agent-undo hook --agent <id>
                                 │
                 src/agents/<id>.ts   normalize(): which event? turn-start / turn-end / before-tool / after-edit
                                 │
                 src/hook.ts          take a snapshot, print the agent's "carry on" reply, exit 0
                                 │
                 src/store.ts         temp index → git add -A → write-tree → catalog commit → refs/my-agent-undo/catalog
```

## Modules

| File | Job |
| --- | --- |
| `src/git.ts` | Runs git without a shell, with a clean environment (no inherited `GIT_*` variables). |
| `src/store.ts` | Finds where snapshots live, writes the working folder as a tree, keeps the catalog. |
| `src/restore.ts` | Restore, undo, redo, gc. |
| `src/hook.ts` | Turns one hook call into (maybe) one snapshot. Never throws, never blocks. |
| `src/agents/` | One adapter per agent: reads its payload, knows its "carry on" reply. |
| `src/install/` | `init` / `uninstall`: merges hook entries into each agent's config file. |
| `src/cli.ts` | The command line. |

## Storage

- **Tree per snapshot.** `writeWorktreeTree` copies the real index (keeping its timestamps, so git's "racy" check still works), runs `git add -A` into the copy and `git write-tree`. Untracked files over `maxFileSizeMB` and `exclude` globs are left out with `:(exclude)` pathspecs.
- **One catalog.** `refs/my-agent-undo/catalog` points to a parentless commit whose tree is `index.json` (id, time, tree, labels) plus one `s-<id>` folder per snapshot, which keeps every snapshot reachable for git's garbage collection. Each change writes a new catalog commit and swaps the ref with a compare-and-swap `update-ref`, retrying when hooks run at the same time. Old catalog commits become unreachable and git cleans them up.
- **Ids** are `<13-digit milliseconds>-<4 hex>`, so sorting by id sorts by time.
- **Cursor.** `<git dir>/my-agent-undo/cursor` remembers where the last undo/redo/restore went, so repeated `undo` keeps walking back. Any new snapshot from a hook clears it.

## Restore

1. Write the current folder as a tree. If no snapshot has that tree, save it (`pre-restore`), so the restore can be undone.
2. `git diff-tree --raw` between the current tree and the target.
3. Delete files the target lacks, then remove empty folders.
4. `read-tree` the target into a temporary index and `checkout-index -f` only the changed paths. The real index is never written.

## Adapters

Adapted from the hook adapters in SecretGuardian's hooks core (same author, MIT), trimmed to what undo needs: no shell parser. If that core is published as a package, these adapters can move onto it.

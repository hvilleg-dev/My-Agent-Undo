import { randomBytes } from 'node:crypto';
import { lstatSync, readdirSync, rmdirSync, rmSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import {
  deleteSnapshots,
  listSnapshots,
  readCursor,
  recordTree,
  type Snapshot,
  type Store,
  StoreError,
  storeGit,
  writeCursor,
  writeWorktreeTree,
} from './store.js';

export interface FileChange {
  /** `A` added, `M` modified, `D` deleted, `T` type changed (as seen going from the current state to the target). */
  status: string;
  path: string;
}

export interface RestoreResult {
  target: Snapshot;
  /** Safety snapshot of the state before the restore, when that state was not saved yet. */
  safety?: Snapshot;
  changes: FileChange[];
  /** Paths that could not be restored (for example a submodule or a folder in the way). */
  skipped: string[];
}

/** Finds a snapshot by list number (1 = newest), id or id prefix. */
export function resolveSnapshot(snaps: Snapshot[], spec: string): Snapshot {
  const s = spec.trim().replace(/^[#@]/, '');
  if (/^\d{1,6}$/.test(s)) {
    const n = Number(s);
    const hit = snaps[n - 1];
    if (!hit) throw new StoreError(`no snapshot #${n} (there are ${snaps.length})`);
    return hit;
  }
  const matches = snaps.filter((x) => x.id === s || x.id.startsWith(s));
  if (matches.length === 1) return matches[0] as Snapshot;
  if (matches.length > 1) throw new StoreError(`"${spec}" matches ${matches.length} snapshots; use more characters`);
  throw new StoreError(`no snapshot matches "${spec}"`);
}

interface RawChange {
  oldMode: string;
  newMode: string;
  status: string;
  path: string;
}

/** Differences between two trees, file by file (no rename detection). */
export async function treeChanges(store: Store, from: string, to: string, paths: string[] = []): Promise<RawChange[]> {
  const args = ['diff-tree', '-r', '-z', '--no-renames', '--raw', from, to];
  if (paths.length) args.push('--', ...paths.map((p) => `:(literal)${p}`));
  const res = await storeGit(store, args);
  const out: RawChange[] = [];
  const parts = res.stdout.split('\0');
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const head = parts[i] ?? '';
    const path = parts[i + 1] ?? '';
    const m = /^:(\d+) (\d+) [0-9a-f]+ [0-9a-f]+ ([A-Z])/.exec(head);
    if (!m || !path) continue;
    out.push({ oldMode: m[1] ?? '', newMode: m[2] ?? '', status: m[3] ?? '', path });
  }
  return out;
}

function insideRoot(root: string, rel: string): string {
  const abs = resolve(root, rel);
  if (abs !== root && !abs.startsWith(root.endsWith(sep) ? root : root + sep)) {
    throw new StoreError(`path leaves the project folder: ${rel}`);
  }
  return abs;
}

function removeEmptyParents(root: string, file: string): void {
  let dir = dirname(file);
  while (dir.startsWith(root + sep) && dir !== root) {
    try {
      if (readdirSync(dir).length > 0) return;
      rmdirSync(dir);
    } catch {
      return;
    }
    dir = dirname(dir);
  }
}

const GITLINK = '160000';

/**
 * Makes the working folder match `target`: writes files that differ and deletes files
 * that the target does not have. Ignored files, the index, branches and commits are
 * left alone. The state before the restore is saved first, so a restore can be undone.
 */
export async function restoreSnapshot(store: Store, target: Snapshot, opts: { paths?: string[]; dryRun?: boolean } = {}): Promise<RestoreResult> {
  const paths = opts.paths ?? [];
  const snaps = await listSnapshots(store);
  const current = await writeWorktreeTree(store);
  let safety: Snapshot | undefined;
  if (!opts.dryRun && !snaps.some((s) => s.tree === current.tree)) {
    safety = await recordTree(store, current.tree, { kind: 'pre-restore', label: `before restoring ${target.id}` });
  }

  const raw = await treeChanges(store, current.tree, target.tree, paths);
  const changes: FileChange[] = raw.map((c) => ({ status: c.status, path: c.path }));
  const skipped: string[] = [];
  if (opts.dryRun) return { target, safety, changes, skipped };

  // 1) Delete what the target does not have (files first, then empty folders).
  for (const c of raw) {
    if (c.status !== 'D') continue;
    if (c.oldMode === GITLINK) {
      skipped.push(c.path);
      continue;
    }
    const abs = insideRoot(store.root, c.path);
    try {
      const st = lstatSync(abs);
      if (st.isDirectory()) {
        skipped.push(c.path);
        continue;
      }
      unlinkSync(abs);
      removeEmptyParents(store.root, abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') skipped.push(c.path);
    }
  }

  // 2) Write what is new or different, through a temporary index (the real one stays as it is).
  const write = raw.filter((c) => c.status !== 'D' && c.newMode !== GITLINK);
  for (const c of raw) if (c.status !== 'D' && c.newMode === GITLINK) skipped.push(c.path);
  if (write.length > 0) {
    const tmp = join(store.stateDir, `restore-index-${process.pid}-${randomBytes(4).toString('hex')}`);
    try {
      const env = { GIT_INDEX_FILE: tmp };
      await storeGit(store, ['read-tree', target.tree], { env });
      const res = await storeGit(store, ['checkout-index', '-f', '-z', '--stdin'], {
        env,
        input: write.map((c) => c.path).join('\0') + '\0',
        check: false,
      });
      if (res.code !== 0) {
        for (const m of res.stderr.matchAll(/^(?:error|warning): .*?'?([^'\n]+)'?$/gm)) if (m[1]) skipped.push(m[1]);
        if (skipped.length === 0) throw new StoreError(`could not write files: ${res.stderr.trim()}`);
      }
    } finally {
      rmSync(tmp, { force: true });
      rmSync(`${tmp}.lock`, { force: true });
    }
  }

  // A partial restore (some paths only) leaves the folder between snapshots, so undo/redo start over.
  writeCursor(store, paths.length === 0 ? target.id : undefined);
  return { target, safety, changes, skipped };
}

export interface Position {
  snaps: Snapshot[];
  currentTree: string;
  /** Index in `snaps` of the snapshot the working folder matches, or -1 when the current state is not saved. */
  index: number;
}

/** Works out where the working folder sits in the snapshot list. */
export async function currentPosition(store: Store): Promise<Position> {
  const snaps = await listSnapshots(store);
  if (snaps.length === 0) return { snaps, currentTree: '', index: -1 };
  const { tree } = await writeWorktreeTree(store);
  const cursor = readCursor(store);
  let index = cursor ? snaps.findIndex((s) => s.id === cursor && s.tree === tree) : -1;
  if (index < 0) index = snaps.findIndex((s) => s.tree === tree);
  return { snaps, currentTree: tree, index };
}

/** Goes back to the previous state that differs from now (by default, before the agent's last turn). */
export async function undo(store: Store, steps = 1): Promise<RestoreResult | undefined> {
  const pos = await currentPosition(store);
  let tree = pos.currentTree;
  let target: Snapshot | undefined;
  for (let i = pos.index + 1, left = steps; i < pos.snaps.length && left > 0; i++) {
    const s = pos.snaps[i] as Snapshot;
    if (s.tree === tree) continue;
    target = s;
    tree = s.tree;
    left--;
  }
  if (!target) return undefined;
  return restoreSnapshot(store, target);
}

/** Goes forward again after an undo. */
export async function redo(store: Store, steps = 1): Promise<RestoreResult | undefined> {
  const pos = await currentPosition(store);
  if (pos.index < 0) return undefined;
  let tree = pos.currentTree;
  let target: Snapshot | undefined;
  for (let i = pos.index - 1, left = steps; i >= 0 && left > 0; i--) {
    const s = pos.snaps[i] as Snapshot;
    if (s.tree === tree) continue;
    target = s;
    tree = s.tree;
    left--;
  }
  if (!target) return undefined;
  return restoreSnapshot(store, target);
}

export interface GcResult {
  removed: Snapshot[];
  kept: number;
}

/** Drops snapshots beyond `keep` or older than `keepDays` (the newest one always stays). */
export async function gc(store: Store, opts: { keep?: number; keepDays?: number; dryRun?: boolean; now?: number } = {}): Promise<GcResult> {
  const keep = opts.keep ?? store.config.keep;
  const keepDays = opts.keepDays ?? store.config.keepDays;
  const now = opts.now ?? Date.now() / 1000;
  const snaps = await listSnapshots(store);
  const cursor = readCursor(store);
  const removed = snaps.filter((s, i) => {
    if (i === 0) return false;
    if (s.id === cursor) return false;
    return (keep > 0 && i >= keep) || (keepDays > 0 && now - s.time > keepDays * 86400);
  });
  if (!opts.dryRun) {
    await deleteSnapshots(store, removed);
    if (store.mode === 'private') await storeGit(store, ['gc', '--quiet', '--prune=now'], { check: false });
  }
  return { removed, kept: snaps.length - removed.length };
}

/** Clears every snapshot of this working folder. */
export async function clearAll(store: Store): Promise<number> {
  const snaps = await listSnapshots(store);
  await deleteSnapshots(store, snaps);
  writeCursor(store, undefined);
  return snaps.length;
}

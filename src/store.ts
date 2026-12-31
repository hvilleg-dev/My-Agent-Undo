import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, resolve, win32 } from 'node:path';
import { type Config, loadConfig } from './config.js';
import { git } from './git.js';

/** Folder name of the private store used in folders that are not git repositories. */
export const PRIVATE_DIR = '.my-agent-undo';

/** Excludes written into a private store, so a plain folder never snapshots dependency trees. */
export const PRIVATE_DEFAULT_EXCLUDES = [
  `/${PRIVATE_DIR}/`,
  'node_modules/',
  '.venv/',
  'venv/',
  '__pycache__/',
  '.DS_Store',
  'Thumbs.db',
];

/**
 * Where snapshots live for one working folder.
 *
 * - `repo`: inside the project's own git repository, behind one hidden ref under
 *   `refs/my-agent-undo/`. Branches, the index and the working tree are never touched.
 * - `private`: for folders that are not git repositories, a separate git directory
 *   at `<root>/.my-agent-undo/git` whose work tree is the folder.
 */
export interface Store {
  mode: 'repo' | 'private';
  /** Top of the working tree. */
  root: string;
  /** Git directory used for objects and refs. */
  gitDir: string;
  /** Folder for this tool's own state files (cursor, temporary indexes, log). */
  stateDir: string;
  /**
   * The one hidden ref that holds every snapshot, e.g. `refs/my-agent-undo/catalog`.
   * It points at a single commit whose tree has one folder per snapshot plus `index.json`,
   * so `git log --all` and git GUIs show one entry, not one per snapshot.
   */
  catalogRef: string;
  /** Real index of the repository (only for `repo`), copied to speed up `git add`. */
  realIndex?: string;
  config: Config;
}

export interface SnapshotMeta {
  /** `turn-start`, `turn-end`, `before-tool`, `after-edit`, `manual` or `pre-restore`. */
  kind: string;
  agent?: string;
  session?: string;
  turn?: string;
  /** Short text shown in `list` (first words of the prompt, tool name, your label). */
  label?: string;
}

export interface Snapshot {
  /** Short id, e.g. `1766409600123-a1b2` (sortable: milliseconds, then a random suffix). */
  id: string;
  /** Git tree with the folder's files at that moment. */
  tree: string;
  /** Unix time in seconds. */
  time: number;
  meta: SnapshotMeta;
}

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

export interface OpenOptions {
  /** Create a private store when `cwd` is not inside a git repository (default true). */
  allowPrivate?: boolean;
  /** Create missing folders (default false: reading commands never write). */
  create?: boolean;
}

function realOrSelf(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    return p;
  }
}

/**
 * True for the home folder or a filesystem/drive root, where a private store would snapshot
 * (and a restore could delete) far more than one project. Paths are compared the way the
 * system does: through symlinks, without a trailing separator, and ignoring letter case on
 * Windows and macOS, so `c:\users\me` is caught as well as `C:\Users\Me`.
 */
export function isUnsafeRoot(dir: string, home: string = homedir(), platform: NodeJS.Platform = process.platform): boolean {
  const p = platform === 'win32' ? win32 : posix;
  const norm = (x: string) => {
    let out = p.resolve(platform === process.platform ? realOrSelf(x) : x);
    const root = p.parse(out).root;
    while (out.length > root.length && /[\\/]$/.test(out)) out = out.slice(0, -1);
    return platform === 'win32' || platform === 'darwin' ? out.toLowerCase() : out;
  };
  const abs = norm(dir);
  if (abs === norm(p.parse(abs).root)) return true;
  return home !== '' && abs === norm(home);
}

function findPrivateRoot(start: string): string | undefined {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, PRIVATE_DIR, 'git', 'HEAD'))) return dir;
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

/** Finds (and with `create`, prepares) the store for a working folder. */
export async function openStore(cwd: string, opts: OpenOptions = {}): Promise<Store> {
  const dir = resolve(cwd);
  if (!existsSync(dir)) throw new StoreError(`folder does not exist: ${dir}`);
  const probe = await git(['rev-parse', '--is-bare-repository', '--show-toplevel', '--absolute-git-dir'], {
    cwd: dir,
    check: false,
  });
  if (probe.code === 0) {
    const [bare, top, gitDirRaw] = probe.stdout.trim().split('\n');
    if (bare === 'true' || !top || !gitDirRaw) throw new StoreError('bare repositories have no working files to snapshot');
    const gitDir = resolve(gitDirRaw);
    // Linked worktrees share refs with the main one, so each gets its own catalog.
    // Their git directory has a `commondir` file (comparing paths breaks on Windows short names).
    const linked = existsSync(join(gitDir, 'commondir'));
    const catalogRef = linked ? `refs/my-agent-undo/wt-${basename(gitDir)}/catalog` : 'refs/my-agent-undo/catalog';
    const stateDir = join(gitDir, 'my-agent-undo');
    if (opts.create) mkdirSync(stateDir, { recursive: true });
    return { mode: 'repo', root: resolve(top), gitDir, stateDir, catalogRef, realIndex: join(gitDir, 'index'), config: loadConfig(resolve(top)) };
  }

  const existing = findPrivateRoot(dir);
  const root = existing ?? dir;
  const gitDir = join(root, PRIVATE_DIR, 'git');
  if (!existing) {
    if (opts.allowPrivate === false) throw new StoreError(`not a git repository: ${dir}`);
    if (isUnsafeRoot(root)) {
      throw new StoreError(`refusing to snapshot ${root} (home or filesystem root). Run it inside a project folder.`);
    }
    if (opts.create) {
      mkdirSync(join(root, PRIVATE_DIR), { recursive: true });
      await git(['init', '--quiet', '--bare', gitDir], { cwd: root });
      await git(['config', 'core.bare', 'false'], { cwd: root, env: { GIT_DIR: gitDir } });
      mkdirSync(join(gitDir, 'info'), { recursive: true });
      writeFileSync(join(gitDir, 'info', 'exclude'), PRIVATE_DEFAULT_EXCLUDES.join('\n') + '\n');
      writeFileSync(join(root, PRIVATE_DIR, '.gitignore'), '*\n');
    }
  }
  const stateDir = join(root, PRIVATE_DIR, 'state');
  if (opts.create) mkdirSync(stateDir, { recursive: true });
  return { mode: 'private', root, gitDir, stateDir, catalogRef: 'refs/my-agent-undo/catalog', config: loadConfig(root) };
}

/** Env that points git at the store (only needed for private stores). */
export function storeEnv(store: Store, extra: Record<string, string> = {}): Record<string, string> {
  if (store.mode === 'private') return { GIT_DIR: store.gitDir, GIT_WORK_TREE: store.root, ...extra };
  return { ...extra };
}

/**
 * Settings for every git call on the store: snapshots keep files byte for byte, whatever
 * `core.autocrlf` says (otherwise a restore on Windows could turn LF files into CRLF).
 */
const STORE_CONFIG = ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.eol=lf'];

export function storeGit(store: Store, args: string[], extra: { env?: Record<string, string>; input?: string; check?: boolean } = {}) {
  return git([...STORE_CONFIG, ...args], { cwd: store.root, env: storeEnv(store, extra.env), input: extra.input, check: extra.check });
}

function tempIndexPath(store: Store): string {
  mkdirSync(store.stateDir, { recursive: true });
  return join(store.stateDir, `index-${process.pid}-${randomBytes(4).toString('hex')}`);
}

/** Untracked, not-ignored files larger than the size limit; they are left out of snapshots. */
async function bigUntracked(store: Store, indexFile: string): Promise<string[]> {
  const limit = store.config.maxFileSizeMB * 1024 * 1024;
  if (!(limit > 0)) return [];
  const res = await storeGit(store, ['ls-files', '-z', '--others', '--exclude-standard'], { env: { GIT_INDEX_FILE: indexFile } });
  const big: string[] = [];
  for (const rel of res.stdout.split('\0')) {
    if (!rel) continue;
    try {
      const st = lstatSync(join(store.root, rel));
      if (st.isFile() && st.size > limit) big.push(rel);
    } catch {
      // The file went away while we looked: nothing to leave out.
    }
  }
  return big;
}

export interface TreeResult {
  tree: string;
  /** Files left out because of `maxFileSizeMB`. */
  skipped: string[];
  /** Files git could not read (permissions, locks); they keep their previous content in the snapshot. */
  unreadable: string[];
}

async function addAndWrite(store: Store, indexFile: string): Promise<TreeResult> {
  const env = { GIT_INDEX_FILE: indexFile };
  const skipped = await bigUntracked(store, indexFile);
  const specs = ['.', ...skipped.map((p) => `:(exclude,literal)${p}`), ...store.config.exclude.map((g) => `:(exclude,glob)${g}`)];
  // --ignore-errors: a file that cannot be read must not stop the whole snapshot.
  const add = await storeGit(
    store,
    ['add', '-A', '--ignore-errors', '--pathspec-from-file=-', '--pathspec-file-nul'],
    { env, input: specs.join('\0') + '\0', check: false },
  );
  const unreadable = [...add.stderr.matchAll(/unable to (?:index|read|stat) file '?([^'\n]+)'?/g)].map((m) => m[1] ?? '');
  const tree = (await storeGit(store, ['write-tree'], { env })).stdout.trim();
  return { tree, skipped, unreadable };
}

/**
 * Writes the current state of the working folder (tracked and untracked files,
 * minus ignored ones) as a git tree, using a temporary index. The real index,
 * branches and working files are not changed.
 */
export async function writeWorktreeTree(store: Store): Promise<TreeResult> {
  const tmp = tempIndexPath(store);
  const cache = join(store.stateDir, 'cache-index');
  try {
    const seed = store.mode === 'repo' ? store.realIndex : cache;
    let result: TreeResult;
    if (seed && existsSync(seed)) {
      // Starting from a copy of the real index lets git reuse its file-stat cache (fast).
      // The copy keeps the original's timestamps: git compares them with file times to spot
      // files changed in the same second as the index was written ("racy git").
      copyFileSync(seed, tmp);
      const st = statSync(seed);
      utimesSync(tmp, st.atime, st.mtime);
      try {
        result = await addAndWrite(store, tmp);
      } catch {
        // Unusual index setups (split index, newer index format): start from an empty index instead.
        rmSync(tmp, { force: true });
        result = await addAndWrite(store, tmp);
      }
    } else {
      result = await addAndWrite(store, tmp);
    }
    if (store.mode === 'private') renameSync(tmp, cache);
    return result;
  } finally {
    rmSync(tmp, { force: true });
    rmSync(`${tmp}.lock`, { force: true });
  }
}

interface CatalogEntry {
  id: string;
  tree: string;
  time: number;
  meta: SnapshotMeta;
}

interface Catalog {
  /** Commit the ref pointed at when read (for a safe compare-and-swap update), or '' if none. */
  commit: string;
  entries: CatalogEntry[];
}

const IDENTITY = {
  GIT_AUTHOR_NAME: 'my-agent-undo',
  GIT_AUTHOR_EMAIL: 'my-agent-undo@localhost',
  GIT_COMMITTER_NAME: 'my-agent-undo',
  GIT_COMMITTER_EMAIL: 'my-agent-undo@localhost',
};

function cleanMeta(meta: SnapshotMeta): SnapshotMeta {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(meta)) if (typeof v === 'string' && v) out[k] = v;
  return out as unknown as SnapshotMeta;
}

async function readCatalog(store: Store): Promise<Catalog> {
  if (!existsSync(store.gitDir)) return { commit: '', entries: [] };
  const ref = await storeGit(store, ['rev-parse', '--verify', '--quiet', `${store.catalogRef}^{commit}`], { check: false });
  const commit = ref.stdout.trim();
  if (ref.code !== 0 || !commit) return { commit: '', entries: [] };
  const blob = await storeGit(store, ['cat-file', 'blob', `${commit}:index.json`], { check: false });
  if (blob.code !== 0) return { commit, entries: [] };
  try {
    const parsed = JSON.parse(blob.stdout) as { snapshots?: unknown };
    const list = Array.isArray(parsed.snapshots) ? parsed.snapshots : [];
    const entries = list.filter(
      (e): e is CatalogEntry =>
        !!e && typeof e === 'object' && typeof (e as CatalogEntry).id === 'string' && /^[0-9a-f]{40,64}$/.test(String((e as CatalogEntry).tree)),
    );
    return { commit, entries };
  } catch {
    return { commit, entries: [] };
  }
}

async function writeCatalog(store: Store, base: Catalog, entries: CatalogEntry[]): Promise<boolean> {
  const sorted = [...entries].sort((x, y) => (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
  if (sorted.length === 0) {
    if (!base.commit) return true;
    const del = await storeGit(store, ['update-ref', '-d', store.catalogRef, base.commit], { check: false });
    return del.code === 0;
  }
  const json = JSON.stringify({ version: 1, snapshots: sorted }, null, 1) + '\n';
  const blob = (await storeGit(store, ['hash-object', '-w', '--stdin'], { input: json })).stdout.trim();
  const lines = [`100644 blob ${blob}\tindex.json`, ...sorted.map((e) => `040000 tree ${e.tree}\ts-${e.id}`)];
  const tree = (await storeGit(store, ['mktree'], { input: lines.join('\n') + '\n' })).stdout.trim();
  const commit = (
    await storeGit(store, ['commit-tree', tree, '-m', `my-agent-undo: ${sorted.length} snapshot(s) of your working files (not part of your history)`], {
      env: IDENTITY,
    })
  ).stdout.trim();
  // Compare-and-swap: fails if another hook changed the catalog since we read it.
  const upd = await storeGit(store, ['update-ref', store.catalogRef, commit, base.commit], { check: false });
  return upd.code === 0;
}

/** Reads the catalog, applies `change` and writes it back, retrying when hooks run at the same time. */
async function updateCatalog(store: Store, change: (entries: CatalogEntry[]) => CatalogEntry[]): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cat = await readCatalog(store);
    if (await writeCatalog(store, cat, change(cat.entries))) return;
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (attempt + 1)));
  }
  throw new StoreError('could not update the snapshot list (too many changes at the same time); try again');
}

/** Lists snapshots, newest first. */
export async function listSnapshots(store: Store): Promise<Snapshot[]> {
  const { entries } = await readCatalog(store);
  return entries.map((e) => ({ id: e.id, tree: e.tree, time: e.time, meta: e.meta ?? { kind: 'unknown' } }));
}

let lastStamp = 0;
function newId(): string {
  let now = Date.now();
  if (now <= lastStamp) now = lastStamp + 1;
  lastStamp = now;
  return `${String(now).padStart(13, '0')}-${randomBytes(2).toString('hex')}`;
}

/** Stores a tree as a new snapshot. */
export async function recordTree(store: Store, tree: string, meta: SnapshotMeta): Promise<Snapshot> {
  const snap: Snapshot = { id: newId(), tree, time: Math.floor(Date.now() / 1000), meta: cleanMeta(meta) };
  const keep = store.config.keep;
  await updateCatalog(store, (entries) => {
    const next = [snap, ...entries.filter((e) => e.id !== snap.id)].sort((x, y) => (x.id < y.id ? 1 : -1));
    // Hooks never let the list grow without end: keep the newest `keep`.
    return keep > 0 ? next.slice(0, keep) : next;
  });
  return snap;
}

export interface SnapshotResult {
  snapshot: Snapshot;
  /** False when nothing changed since the newest snapshot, so none was made. */
  created: boolean;
  skipped: string[];
}

/** Takes a snapshot of the working folder. Skips it when nothing changed since the newest one. */
export async function takeSnapshot(store: Store, meta: SnapshotMeta, opts: { force?: boolean } = {}): Promise<SnapshotResult> {
  const { tree, skipped } = await writeWorktreeTree(store);
  const [latest] = await listSnapshots(store);
  if (latest && latest.tree === tree && !opts.force) return { snapshot: latest, created: false, skipped };
  const snapshot = await recordTree(store, tree, meta);
  return { snapshot, created: true, skipped };
}

/** Removes snapshots from the list. Their files are cleaned up later by git's own garbage collection. */
export async function deleteSnapshots(store: Store, snaps: Snapshot[]): Promise<void> {
  if (snaps.length === 0) return;
  const ids = new Set(snaps.map((s) => s.id));
  await updateCatalog(store, (entries) => entries.filter((e) => !ids.has(e.id)));
}

// --- cursor: where undo/redo last left the working folder ---

function cursorFile(store: Store): string {
  return join(store.stateDir, 'cursor');
}

export function readCursor(store: Store): string | undefined {
  try {
    return readFileSync(cursorFile(store), 'utf8').trim() || undefined;
  } catch {
    return undefined;
  }
}

export function writeCursor(store: Store, id: string | undefined): void {
  if (!id) {
    rmSync(cursorFile(store), { force: true });
    return;
  }
  mkdirSync(store.stateDir, { recursive: true });
  writeFileSync(cursorFile(store), id + '\n');
}

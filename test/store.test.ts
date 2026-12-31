import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listSnapshots, openStore, PRIVATE_DIR, recordTree, StoreError, takeSnapshot, writeWorktreeTree } from '../src/store.js';
import { makeRepo, read, sh, tempDir, write } from './helpers.js';

describe('snapshots in a git repository', () => {
  it('saves tracked and untracked files, leaves ignored files out, and changes nothing else', async () => {
    const dir = makeRepo();
    write(dir, '.gitignore', 'secret.env\nbuild/\n');
    write(dir, 'a.txt', 'two\n');
    write(dir, 'new/file.txt', 'hello\n');
    write(dir, 'secret.env', 'TOKEN=x\n');
    write(dir, 'build/out.js', 'x\n');
    sh(dir, 'add', '.gitignore');
    const indexBefore = readFileSync(join(dir, '.git', 'index'));
    const statusBefore = sh(dir, 'status', '--porcelain');
    const headBefore = sh(dir, 'rev-parse', 'HEAD');

    const store = await openStore(dir, { create: true });
    const { snapshot, created } = await takeSnapshot(store, { kind: 'manual', label: 'test' });
    expect(created).toBe(true);

    const files = sh(dir, 'ls-tree', '-r', '--name-only', snapshot.tree).trim().split('\n');
    expect(files.sort()).toEqual(['.gitignore', 'a.txt', 'new/file.txt']);
    expect(sh(dir, 'show', `${snapshot.tree}:a.txt`)).toBe('two\n');

    expect(readFileSync(join(dir, '.git', 'index'))).toEqual(indexBefore);
    expect(sh(dir, 'status', '--porcelain')).toBe(statusBefore);
    expect(sh(dir, 'rev-parse', 'HEAD')).toBe(headBefore);
    expect(sh(dir, 'branch', '--list').trim()).toBe('* main');
    expect(read(dir, 'a.txt')).toBe('two\n');
  });

  it('skips a snapshot when nothing changed since the newest one', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    const first = await takeSnapshot(store, { kind: 'turn-start' });
    const second = await takeSnapshot(store, { kind: 'turn-end' });
    expect(second.created).toBe(false);
    expect(second.snapshot.id).toBe(first.snapshot.id);
    write(dir, 'a.txt', 'changed\n');
    expect((await takeSnapshot(store, { kind: 'turn-end' })).created).toBe(true);
    expect(await listSnapshots(store)).toHaveLength(2);
  });

  it('records a same-size edit made right after a commit', async () => {
    // "Racy git": a copied index must keep its timestamps, or such edits can be missed.
    for (let i = 0; i < 5; i++) {
      const dir = makeRepo();
      const store = await openStore(dir, { create: true });
      write(dir, 'a.txt', 'two\n'); // same size as "one\n"
      const { snapshot } = await takeSnapshot(store, { kind: 'manual' });
      expect(sh(dir, 'show', `${snapshot.tree}:a.txt`)).toBe('two\n');
    }
  });

  it('lists snapshots newest first with their labels', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await takeSnapshot(store, { kind: 'turn-start', agent: 'claude-code', label: 'first' });
    write(dir, 'a.txt', 'x\n');
    await takeSnapshot(store, { kind: 'turn-end', agent: 'claude-code' });
    const snaps = await listSnapshots(store);
    expect(snaps.map((s) => s.meta.kind)).toEqual(['turn-end', 'turn-start']);
    expect(snaps[1]?.meta.label).toBe('first');
    expect(snaps[0]!.id > snaps[1]!.id).toBe(true);
  });

  it('adds one entry to `git log --all`, however many snapshots there are', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    for (let i = 0; i < 5; i++) {
      write(dir, 'a.txt', `v${i}\n`);
      await takeSnapshot(store, { kind: 'manual' });
    }
    const log = sh(dir, 'log', '--all', '--oneline').trim().split('\n');
    expect(log).toHaveLength(2);
    expect(sh(dir, 'for-each-ref', '--format=%(refname)', 'refs/my-agent-undo').trim()).toBe('refs/my-agent-undo/catalog');
    // The snapshots survive git's own garbage collection.
    sh(dir, 'gc', '--quiet', '--prune=now');
    const snaps = await listSnapshots(store);
    expect(snaps).toHaveLength(5);
    expect(sh(dir, 'show', `${snaps[4]!.tree}:a.txt`)).toBe('v0\n');
  });

  it('leaves out untracked files bigger than maxFileSizeMB', async () => {
    const dir = makeRepo();
    write(dir, '.my-agent-undo.json', JSON.stringify({ maxFileSizeMB: 0.001 }));
    write(dir, 'big.bin', 'x'.repeat(5000));
    write(dir, 'small.txt', 'ok\n');
    const store = await openStore(dir, { create: true });
    const { snapshot, skipped } = await takeSnapshot(store, { kind: 'manual' });
    expect(skipped).toEqual(['big.bin']);
    const files = sh(dir, 'ls-tree', '-r', '--name-only', snapshot.tree);
    expect(files).toContain('small.txt');
    expect(files).not.toContain('big.bin');
  });

  it('honours extra exclude patterns from the config file', async () => {
    const dir = makeRepo();
    write(dir, '.my-agent-undo.json', JSON.stringify({ exclude: ['logs/**', '*.tmp'] }));
    write(dir, 'logs/today.log', 'x\n');
    write(dir, 'scratch.tmp', 'x\n');
    write(dir, 'keep.md', 'x\n');
    const store = await openStore(dir, { create: true });
    const files = sh(dir, 'ls-tree', '-r', '--name-only', (await writeWorktreeTree(store)).tree);
    expect(files).toContain('keep.md');
    expect(files).not.toContain('today.log');
    expect(files).not.toContain('scratch.tmp');
  });

  it('works in a repository with no commits yet', async () => {
    const dir = makeRepo({ commit: false });
    const store = await openStore(dir, { create: true });
    const { snapshot } = await takeSnapshot(store, { kind: 'manual' });
    expect(sh(dir, 'show', `${snapshot.tree}:a.txt`)).toBe('one\n');
  });

  it('keeps a separate list for each linked worktree', async () => {
    const dir = makeRepo();
    const wt = join(tempDir(), 'wt');
    sh(dir, 'worktree', 'add', '-q', wt, '-b', 'feature');
    const main = await openStore(dir, { create: true });
    const linked = await openStore(wt, { create: true });
    expect(linked.catalogRef).not.toBe(main.catalogRef);
    write(wt, 'a.txt', 'in worktree\n');
    await takeSnapshot(linked, { kind: 'manual' });
    expect(await listSnapshots(main)).toHaveLength(0);
    expect(await listSnapshots(linked)).toHaveLength(1);
  });

  it('keeps every snapshot when several hooks write at the same time', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    const { tree } = await writeWorktreeTree(store);
    await Promise.all(Array.from({ length: 6 }, (_, i) => recordTree(store, tree, { kind: 'manual', label: `n${i}` })));
    expect(await listSnapshots(store)).toHaveLength(6);
  });

  it('drops the oldest snapshots past `keep`', async () => {
    const dir = makeRepo();
    write(dir, '.my-agent-undo.json', JSON.stringify({ keep: 3 }));
    const store = await openStore(dir, { create: true });
    for (let i = 0; i < 5; i++) {
      write(dir, 'a.txt', `v${i}\n`);
      await takeSnapshot(store, { kind: 'manual', label: `v${i}` });
    }
    const snaps = await listSnapshots(store);
    expect(snaps.map((s) => s.meta.label)).toEqual(['v4', 'v3', 'v2']);
  });
});

describe('folders that are not git repositories', () => {
  it('uses a private store and never snapshots node_modules', async () => {
    const dir = tempDir();
    write(dir, 'notes.md', 'hi\n');
    write(dir, 'node_modules/pkg/index.js', 'x\n');
    const store = await openStore(dir, { create: true });
    expect(store.mode).toBe('private');
    const { snapshot } = await takeSnapshot(store, { kind: 'manual' });
    const files = sh(dir, `--git-dir=${store.gitDir}`, 'ls-tree', '-r', '--name-only', snapshot.tree);
    expect(files.trim()).toBe('notes.md');
    expect(existsSync(join(dir, PRIVATE_DIR, '.gitignore'))).toBe(true);
    expect(existsSync(join(dir, '.git'))).toBe(false);
    // A subfolder finds the same store.
    const sub = await openStore(join(dir), { create: false });
    expect(sub.root).toBe(dir);
  });

  it('can be limited to git repositories', async () => {
    const dir = tempDir();
    await expect(openStore(dir, { create: true, allowPrivate: false })).rejects.toBeInstanceOf(StoreError);
    expect(existsSync(join(dir, PRIVATE_DIR))).toBe(false);
  });

  it('refuses to snapshot the home folder', async () => {
    const fakeHome = tempDir();
    const old = process.env.HOME;
    const oldProfile = process.env.USERPROFILE;
    process.env.HOME = fakeHome;
    process.env.USERPROFILE = fakeHome;
    try {
      await expect(openStore(fakeHome, { create: true })).rejects.toThrow(/home or filesystem root/);
    } finally {
      process.env.HOME = old;
      process.env.USERPROFILE = oldProfile;
    }
  });

  it('spots the home folder and drive roots however the path is written', async () => {
    const { isUnsafeRoot } = await import('../src/store.js');
    // Windows: letter case, trailing separators and forward slashes do not matter.
    expect(isUnsafeRoot('c:\\users\\me', 'C:\\Users\\Me', 'win32')).toBe(true);
    expect(isUnsafeRoot('C:/Users/Me/', 'C:\\Users\\Me', 'win32')).toBe(true);
    expect(isUnsafeRoot('C:\\', 'C:\\Users\\Me', 'win32')).toBe(true);
    expect(isUnsafeRoot('d:/', 'C:\\Users\\Me', 'win32')).toBe(true);
    expect(isUnsafeRoot('C:\\Users\\Me\\project', 'C:\\Users\\Me', 'win32')).toBe(false);
    // Linux is case-sensitive; macOS is not.
    expect(isUnsafeRoot('/home/me/', '/home/me', 'linux')).toBe(true);
    expect(isUnsafeRoot('/', '/home/me', 'linux')).toBe(true);
    expect(isUnsafeRoot('/home/Me', '/home/me', 'linux')).toBe(false);
    expect(isUnsafeRoot('/Users/Me', '/Users/me', 'darwin')).toBe(true);
    expect(isUnsafeRoot('/home/me/project', '/home/me', 'linux')).toBe(false);
  });

  it('does not create anything when only reading', async () => {
    const dir = tempDir();
    const store = await openStore(dir);
    expect(await listSnapshots(store)).toEqual([]);
    expect(existsSync(join(dir, PRIVATE_DIR))).toBe(false);
    expect(statSync(dir).isDirectory()).toBe(true);
  });
});

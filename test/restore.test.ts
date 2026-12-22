import { chmodSync, existsSync, lstatSync, readlinkSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clearAll, currentPosition, gc, redo, resolveSnapshot, restoreSnapshot, undo } from '../src/restore.js';
import { listSnapshots, openStore, readCursor, type Store, takeSnapshot } from '../src/store.js';
import { makeRepo, read, sh, tempDir, write } from './helpers.js';

/** Simulates one agent turn: snapshot, change files, snapshot. */
async function turn(store: Store, change: () => void, label = 'turn'): Promise<void> {
  await takeSnapshot(store, { kind: 'turn-start', agent: 'claude-code', label });
  change();
  await takeSnapshot(store, { kind: 'turn-end', agent: 'claude-code' });
}

describe('restore', () => {
  it('brings back changed, deleted and new files and leaves ignored files and the index alone', async () => {
    const dir = makeRepo();
    write(dir, '.gitignore', '*.log\n');
    write(dir, 'keep.log', 'log before\n');
    write(dir, 'b.txt', 'b\n');
    write(dir, 'staged.txt', 'staged\n');
    sh(dir, 'add', 'staged.txt');
    const store = await openStore(dir, { create: true });
    const before = (await takeSnapshot(store, { kind: 'turn-start' })).snapshot;

    write(dir, 'a.txt', 'agent changed this\n');
    sh(dir, 'rm', '-q', '--cached', 'staged.txt');
    sh(dir, 'add', 'staged.txt');
    write(dir, 'deep/new/dir/file.txt', 'new\n');
    write(dir, 'keep.log', 'log after\n');
    sh(dir, 'clean', '-q', '-f', 'b.txt');
    const cachedBefore = sh(dir, 'diff', '--cached', '--name-only');

    const res = await restoreSnapshot(store, before);
    expect(read(dir, 'a.txt')).toBe('one\n');
    expect(read(dir, 'b.txt')).toBe('b\n');
    expect(existsSync(join(dir, 'deep'))).toBe(false);
    expect(read(dir, 'keep.log')).toBe('log after\n');
    expect(sh(dir, 'diff', '--cached', '--name-only')).toBe(cachedBefore);
    expect(res.changes.map((c) => `${c.status} ${c.path}`).sort()).toEqual(['A b.txt', 'D deep/new/dir/file.txt', 'M a.txt']);
    expect(res.safety?.meta.kind).toBe('pre-restore');
  });

  it('saves the current files first, so a restore can itself be undone', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    const first = (await takeSnapshot(store, { kind: 'manual' })).snapshot;
    write(dir, 'a.txt', 'unsaved work\n');
    const res = await restoreSnapshot(store, first);
    expect(read(dir, 'a.txt')).toBe('one\n');
    expect(res.safety).toBeDefined();
    await restoreSnapshot(store, res.safety!);
    expect(read(dir, 'a.txt')).toBe('unsaved work\n');
  });

  it('does not save again when the current files are already a snapshot', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'two\n'));
    const [latest, older] = await listSnapshots(store);
    const res = await restoreSnapshot(store, older!);
    expect(res.safety).toBeUndefined();
    expect(latest).toBeDefined();
    expect(await listSnapshots(store)).toHaveLength(2);
  });

  it('can restore just some paths', async () => {
    const dir = makeRepo();
    write(dir, 'b.txt', 'b1\n');
    const store = await openStore(dir, { create: true });
    const snap = (await takeSnapshot(store, { kind: 'manual' })).snapshot;
    write(dir, 'a.txt', 'a2\n');
    write(dir, 'b.txt', 'b2\n');
    await restoreSnapshot(store, snap, { paths: ['b.txt'] });
    expect(read(dir, 'a.txt')).toBe('a2\n');
    expect(read(dir, 'b.txt')).toBe('b1\n');
    expect(readCursor(store)).toBeUndefined();
  });

  it('dry run lists the changes and touches nothing', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    const snap = (await takeSnapshot(store, { kind: 'manual' })).snapshot;
    write(dir, 'a.txt', 'two\n');
    const res = await restoreSnapshot(store, snap, { dryRun: true });
    expect(res.changes).toEqual([{ status: 'M', path: 'a.txt' }]);
    expect(read(dir, 'a.txt')).toBe('two\n');
    expect(await listSnapshots(store)).toHaveLength(1);
  });

  it.skipIf(process.platform === 'win32')('restores the executable bit and symlinks', async () => {
    const dir = makeRepo();
    write(dir, 'run.sh', '#!/bin/sh\necho hi\n');
    chmodSync(join(dir, 'run.sh'), 0o755);
    symlinkSync('a.txt', join(dir, 'link'));
    const store = await openStore(dir, { create: true });
    const snap = (await takeSnapshot(store, { kind: 'manual' })).snapshot;
    chmodSync(join(dir, 'run.sh'), 0o644);
    sh(dir, 'clean', '-q', '-f', 'link');
    await restoreSnapshot(store, snap);
    expect(statSync(join(dir, 'run.sh')).mode & 0o111).not.toBe(0);
    expect(lstatSync(join(dir, 'link')).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(dir, 'link'))).toBe('a.txt');
  });

  it('works in a folder that is not a git repository', async () => {
    const dir = tempDir();
    write(dir, 'notes.md', 'v1\n');
    const store = await openStore(dir, { create: true });
    await turn(store, () => {
      write(dir, 'notes.md', 'v2\n');
      write(dir, 'extra.md', 'x\n');
    });
    await undo(store);
    expect(read(dir, 'notes.md')).toBe('v1\n');
    expect(existsSync(join(dir, 'extra.md'))).toBe(false);
    await redo(store);
    expect(read(dir, 'notes.md')).toBe('v2\n');
  });
});

describe('undo and redo', () => {
  it('steps back and forward through agent turns', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'two\n'), 'first');
    await turn(store, () => write(dir, 'a.txt', 'three\n'), 'second');

    await undo(store);
    expect(read(dir, 'a.txt')).toBe('two\n');
    await undo(store);
    expect(read(dir, 'a.txt')).toBe('one\n');
    expect(await undo(store)).toBeUndefined();
    await redo(store);
    expect(read(dir, 'a.txt')).toBe('two\n');
    await redo(store);
    expect(read(dir, 'a.txt')).toBe('three\n');
    expect(await redo(store)).toBeUndefined();
  });

  it('takes several steps at once', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'two\n'));
    await turn(store, () => write(dir, 'a.txt', 'three\n'));
    await turn(store, () => write(dir, 'a.txt', 'four\n'));
    await undo(store, 3);
    expect(read(dir, 'a.txt')).toBe('one\n');
    await redo(store, 2);
    expect(read(dir, 'a.txt')).toBe('three\n');
  });

  it('keeps your own unsaved edits reachable with redo', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'agent\n'));
    write(dir, 'a.txt', 'my own edit\n');
    await undo(store);
    expect(read(dir, 'a.txt')).toBe('agent\n');
    await redo(store);
    expect(read(dir, 'a.txt')).toBe('my own edit\n');
  });

  it('after an undo, a new turn becomes the newest state', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'two\n'));
    await undo(store);
    expect(readCursor(store)).toBeDefined();
    await turn(store, () => write(dir, 'a.txt', 'other path\n'));
    const pos = await currentPosition(store);
    expect(pos.index).toBe(0);
    await undo(store);
    expect(read(dir, 'a.txt')).toBe('one\n');
  });

  it('says there is nothing to undo when there are no snapshots', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    expect(await undo(store)).toBeUndefined();
    expect(await redo(store)).toBeUndefined();
  });
});

describe('finding snapshots', () => {
  it('accepts list numbers, ids and unique id prefixes', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'two\n'));
    const snaps = await listSnapshots(store);
    expect(resolveSnapshot(snaps, '1')).toBe(snaps[0]);
    expect(resolveSnapshot(snaps, '#2')).toBe(snaps[1]);
    expect(resolveSnapshot(snaps, snaps[1]!.id)).toBe(snaps[1]);
    expect(resolveSnapshot(snaps, snaps[1]!.id.slice(0, 18))).toBe(snaps[1]);
    expect(() => resolveSnapshot(snaps, '9')).toThrow(/no snapshot #9/);
    expect(() => resolveSnapshot(snaps, 'zzz')).toThrow(/no snapshot matches/);
  });
});

describe('gc and clear', () => {
  it('drops snapshots past the count or age limit but keeps the newest', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    for (let i = 0; i < 4; i++) {
      write(dir, 'a.txt', `v${i}\n`);
      await takeSnapshot(store, { kind: 'manual' });
    }
    const dry = await gc(store, { keep: 2, keepDays: 0, dryRun: true });
    expect(dry.removed).toHaveLength(2);
    expect(await listSnapshots(store)).toHaveLength(4);
    await gc(store, { keep: 2, keepDays: 0 });
    expect(await listSnapshots(store)).toHaveLength(2);
    const future = Date.now() / 1000 + 400 * 86400;
    await gc(store, { keep: 0, keepDays: 30, now: future });
    expect(await listSnapshots(store)).toHaveLength(1);
  });

  it('clear removes every snapshot and the ref', async () => {
    const dir = makeRepo();
    const store = await openStore(dir, { create: true });
    await turn(store, () => write(dir, 'a.txt', 'two\n'));
    expect(await clearAll(store)).toBe(2);
    expect(await listSnapshots(store)).toEqual([]);
    expect(sh(dir, 'for-each-ref', 'refs/my-agent-undo').trim()).toBe('');
  });
});

describe('line endings', () => {
  it('keeps LF and CRLF files byte for byte even with core.autocrlf=true', async () => {
    const dir = makeRepo();
    sh(dir, 'config', 'core.autocrlf', 'true');
    write(dir, 'lf.txt', 'a\nb\n');
    write(dir, 'crlf.txt', 'a\r\nb\r\n');
    const store = await openStore(dir, { create: true });
    const snap = (await takeSnapshot(store, { kind: 'manual' })).snapshot;
    write(dir, 'lf.txt', 'changed\n');
    write(dir, 'crlf.txt', 'changed\n');
    await restoreSnapshot(store, snap);
    expect(read(dir, 'lf.txt')).toBe('a\nb\n');
    expect(read(dir, 'crlf.txt')).toBe('a\r\nb\r\n');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../src/cli.js';
import { makeRepo, read, tempDir, write } from './helpers.js';

let out: string[] = [];
let err: string[] = [];

beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => vi.restoreAllMocks());

const run = (...args: string[]) => main(args);

describe('command line', () => {
  it('snap, list, undo, redo', async () => {
    const dir = makeRepo();
    expect(await run('-C', dir, 'snap', 'before', 'my', 'edit')).toBe(0);
    expect(out.join('\n')).toMatch(/Saved snapshot/);
    write(dir, 'a.txt', 'edited\n');
    expect(await run('-C', dir, 'snap')).toBe(0);
    out = [];
    await run('-C', dir, 'list');
    const list = out.join('\n');
    expect(list).toMatch(/→ 1 .* manual/);
    expect(list).toMatch(/2 .* manual: before my edit/);

    out = [];
    await run('-C', dir, 'undo');
    expect(read(dir, 'a.txt')).toBe('one\n');
    expect(out.join('\n')).toMatch(/Went back to snapshot/);
    await run('-C', dir, 'redo');
    expect(read(dir, 'a.txt')).toBe('edited\n');
  });

  it('list marks unsaved changes and supports --json', async () => {
    const dir = makeRepo();
    await run('-C', dir, 'snap');
    write(dir, 'a.txt', 'unsaved\n');
    out = [];
    await run('-C', dir, 'list');
    expect(out[0]).toMatch(/unsaved changes/);
    out = [];
    await run('-C', dir, 'list', '--json');
    const data = JSON.parse(out.join('\n'));
    expect(data.current).toBeNull();
    expect(data.snapshots[0].n).toBe(1);
  });

  it('restore with --dry-run and with paths', async () => {
    const dir = makeRepo();
    write(dir, 'b.txt', 'b1\n');
    await run('-C', dir, 'snap');
    write(dir, 'a.txt', 'a2\n');
    write(dir, 'b.txt', 'b2\n');
    out = [];
    await run('-C', dir, 'restore', '1', '--dry-run');
    expect(out.join('\n')).toMatch(/changed\s+a\.txt/);
    expect(read(dir, 'a.txt')).toBe('a2\n');
    await run('-C', dir, 'restore', '1', '--', 'b.txt');
    expect(read(dir, 'b.txt')).toBe('b1\n');
    expect(read(dir, 'a.txt')).toBe('a2\n');
  });

  it('explains what is missing instead of failing silently', async () => {
    const dir = makeRepo();
    await expect(run('-C', dir, 'restore')).rejects.toThrow(/which snapshot/);
    await expect(run('-C', dir, 'undo', 'zero')).rejects.toThrow(/whole number/);
    out = [];
    await run('-C', dir, 'undo');
    expect(out.join('\n')).toMatch(/Nothing to undo/);
    expect(await run('-C', dir, 'clear')).toBe(1);
    expect(await run('nope')).toBe(1);
    expect(err.join('\n')).toMatch(/Unknown command/);
  });

  it('init needs to know which agents, then writes their config', async () => {
    const dir = tempDir();
    expect(await run('-C', dir, 'init')).toBe(1);
    expect(err.join('\n')).toMatch(/--agent/);
    expect(await run('-C', dir, 'init', '--agent', 'all', '--dry-run')).toBe(0);
    expect(out.join('\n')).toMatch(/would update/);
    expect(await run('-C', dir, 'init', '--agent', 'claude-code,cursor')).toBe(0);
    expect(out.join('\n')).toMatch(/updated .*settings\.local\.json/);
  });

  it('prints help and version', async () => {
    expect(await run('--help')).toBe(0);
    expect(out.join('\n')).toMatch(/per-turn undo and redo/);
    out = [];
    expect(await run('--version')).toBe(0);
    expect(out[0]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('status and gc', async () => {
    const dir = makeRepo();
    await run('-C', dir, 'snap');
    out = [];
    await run('-C', dir, 'status');
    expect(out.join('\n')).toMatch(/refs\/my-agent-undo\/catalog/);
    out = [];
    await run('-C', dir, 'gc', '--dry-run');
    expect(out.join('\n')).toMatch(/Would remove 0 snapshot/);
    await run('-C', dir, 'clear', '--yes');
    expect(out.join('\n')).toMatch(/Deleted 1 snapshot/);
  });
});

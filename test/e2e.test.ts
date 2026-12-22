import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixture, makeRepo, read, write } from './helpers.js';

const cli = join(__dirname, '..', 'dist', 'cli.js');
const built = existsSync(cli);

function runCli(args: string[], input?: string) {
  return spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8' });
}

// Runs the built command the way agents do: a separate process with JSON on stdin.
describe.skipIf(!built)('built command (run `npm run build` first)', () => {
  it('hooks print exactly what each agent expects', () => {
    const dir = makeRepo();
    expect(runCli(['hook', '--agent', 'claude-code'], fixture('claude-code', 'user-prompt-submit', dir)).stdout).toBe('');
    expect(runCli(['hook', '--agent', 'gemini-cli'], fixture('gemini-cli', 'before-agent', dir)).stdout).toBe('{}\n');
    expect(runCli(['hook', '--agent', 'cursor'], fixture('cursor', 'before-submit-prompt', dir)).stdout).toBe('{"continue":true}\n');
    const bad = runCli(['hook', '--agent', 'claude-code'], '{ not json');
    expect(bad.status).toBe(0);
    expect(bad.stdout).toBe('');
  });

  it('a whole turn can be undone from the command line', () => {
    const dir = makeRepo();
    runCli(['hook', '--agent', 'codex'], fixture('codex', 'user-prompt-submit', dir));
    write(dir, 'a.txt', 'agent edit\n');
    write(dir, 'new.txt', 'agent file\n');
    runCli(['hook', '--agent', 'codex'], fixture('codex', 'stop', dir));
    const list = runCli(['-C', dir, 'list']);
    expect(list.stdout).toMatch(/before turn: Fix the failing date parser test/);
    const undo = runCli(['-C', dir, 'undo']);
    expect(undo.status).toBe(0);
    expect(read(dir, 'a.txt')).toBe('one\n');
    expect(existsSync(join(dir, 'new.txt'))).toBe(false);
  });

  it('reports errors on stderr with exit code 1', () => {
    const res = runCli(['restore', '99', '-C', makeRepo()]);
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/my-agent-undo: no snapshot #99/);
  });
});

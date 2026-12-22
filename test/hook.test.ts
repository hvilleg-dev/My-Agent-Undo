import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAgent, normalizeEvent } from '../src/agents/index.js';
import { handleHook, promptLabel } from '../src/hook.js';
import { listSnapshots, openStore, PRIVATE_DIR } from '../src/store.js';
import { fixture, makeRepo, tempDir, write } from './helpers.js';

const CASES = [
  { agent: 'claude-code', start: 'user-prompt-submit', end: 'stop', tool: 'pre-tool-edit', startOut: '', endOut: '' },
  { agent: 'codex', start: 'user-prompt-submit', end: 'stop', tool: 'pre-tool-apply-patch', startOut: '', endOut: '' },
  { agent: 'gemini-cli', start: 'before-agent', end: 'after-agent', tool: 'before-tool-write', startOut: '{}', endOut: '{}' },
  { agent: 'cursor', start: 'before-submit-prompt', end: 'stop', tool: 'after-file-edit', startOut: '{"continue":true}', endOut: '{}' },
];

describe.each(CASES)('$agent hooks', (c) => {
  it('snapshot at turn start and end, and reply so the agent carries on', async () => {
    const dir = makeRepo();
    const start = await handleHook(fixture(c.agent, c.start, dir), { agent: c.agent });
    expect(start.output).toEqual({ stdout: c.startOut, exitCode: 0 });
    expect(start.created).toBe(true);
    expect(start.snapshot?.meta.kind).toBe('turn-start');
    expect(start.snapshot?.meta.agent).toBe(c.agent);
    expect(start.snapshot?.meta.label).toBeTruthy();

    write(dir, 'a.txt', 'changed by the agent\n');
    const end = await handleHook(fixture(c.agent, c.end, dir), { agent: c.agent });
    expect(end.output).toEqual({ stdout: c.endOut, exitCode: 0 });
    expect(end.snapshot?.meta.kind).toBe('turn-end');

    const tool = await handleHook(fixture(c.agent, c.tool, dir), { agent: c.agent });
    expect(['before-tool', 'after-edit']).toContain(tool.event?.action);

    const store = await openStore(dir);
    expect((await listSnapshots(store)).map((s) => s.meta.kind)).toEqual(['turn-end', 'turn-start']);
  });

  it('is recognised without --agent', () => {
    expect(detectAgent(JSON.parse(fixture(c.agent, c.start, '/tmp')))).toBe(c.agent);
  });
});

describe('hook handling', () => {
  it('ignores tools that only read', () => {
    const ev = normalizeEvent(JSON.parse(fixture('claude-code', 'pre-tool-read', '/tmp')), 'claude-code');
    expect(ev.action).toBe('ignore');
  });

  it('never blocks the agent, even with a payload that is not JSON', async () => {
    const run = await handleHook('not json', { agent: 'claude-code' });
    expect(run.output).toEqual({ stdout: '', exitCode: 0 });
    const gem = await handleHook('', { agent: 'gemini-cli' });
    expect(gem.output.stdout).toBe('{}');
    const unknown = await handleHook('{}', { agent: 'no-such-agent' });
    expect(unknown.output.exitCode).toBe(0);
  });

  it('with --git-only, leaves plain folders alone', async () => {
    const dir = tempDir();
    write(dir, 'notes.md', 'x\n');
    const run = await handleHook(fixture('claude-code', 'user-prompt-submit', dir), { agent: 'claude-code', gitOnly: true });
    expect(run.output.exitCode).toBe(0);
    expect(run.snapshot).toBeUndefined();
    expect(existsSync(join(dir, PRIVATE_DIR))).toBe(false);
  });

  it('does not keep prompt text when recordPrompts is off', async () => {
    const dir = makeRepo();
    write(dir, '.my-agent-undo.json', JSON.stringify({ recordPrompts: false }));
    const run = await handleHook(fixture('claude-code', 'user-prompt-submit', dir), { agent: 'claude-code' });
    expect(run.snapshot?.meta.label).toBeUndefined();
  });

  it('cuts long prompts to one short line', () => {
    expect(promptLabel('  fix\n\nthe   bug  ')).toBe('fix the bug');
    const long = promptLabel('x'.repeat(200));
    expect(long).toHaveLength(60);
    expect(long?.endsWith('…')).toBe(true);
    expect(promptLabel('   ')).toBeUndefined();
  });
});

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installHooks } from '../src/install/index.js';
import { tempDir } from './helpers.js';

const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

describe('init', () => {
  it('adds Claude Code hooks to the personal settings file and keeps your own hooks', () => {
    const root = tempDir();
    mkdirSync(join(root, '.claude'));
    const file = join(root, '.claude', 'settings.local.json');
    writeFileSync(
      file,
      JSON.stringify({ permissions: { allow: ['Bash(npm test)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }),
    );
    const [r] = installHooks(['claude-code'], { root });
    expect(r?.file).toBe(file);
    const doc = json(file);
    expect(doc.permissions.allow).toEqual(['Bash(npm test)']);
    expect(doc.hooks.UserPromptSubmit[0].hooks[0].command).toBe('my-agent-undo hook --agent claude-code');
    expect(doc.hooks.Stop).toHaveLength(2);
    expect(doc.hooks.Stop[0].hooks[0].command).toBe('say done');
    expect(doc.hooks.PreToolUse).toBeUndefined();
  });

  it('is safe to run twice', () => {
    const root = tempDir();
    installHooks(['claude-code'], { root, perTool: true });
    const again = installHooks(['claude-code'], { root, perTool: true });
    expect(again[0]?.changed).toBe(false);
    const doc = json(join(root, '.claude', 'settings.local.json'));
    expect(doc.hooks.UserPromptSubmit).toHaveLength(1);
    expect(doc.hooks.PreToolUse[0].matcher).toContain('Edit');
  });

  it('uninstall removes only its own hooks', () => {
    const root = tempDir();
    mkdirSync(join(root, '.claude'));
    const file = join(root, '.claude', 'settings.local.json');
    writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }));
    installHooks(['claude-code'], { root, perTool: true });
    installHooks(['claude-code'], { root, remove: true });
    expect(json(file)).toEqual({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } });
  });

  it('writes the shared Claude Code file with --shared', () => {
    const root = tempDir();
    const [r] = installHooks(['claude-code'], { root, shared: true });
    expect(r?.file).toBe(join(root, '.claude', 'settings.json'));
  });

  it('writes Codex, Gemini CLI and Cursor files in their formats', () => {
    const root = tempDir();
    const res = installHooks(['codex', 'gemini-cli', 'cursor'], { root, perTool: true, command: 'npx --no-install my-agent-undo' });
    const codex = json(join(root, '.codex', 'hooks.json'));
    expect(codex.hooks.UserPromptSubmit[0].hooks[0]).toEqual({ type: 'command', command: 'npx --no-install my-agent-undo hook --agent codex', timeout: 60 });
    expect(codex.hooks.PreToolUse[0].matcher).toContain('apply_patch');
    expect(res[0]?.note).toMatch(/\/hooks/);

    const gemini = json(join(root, '.gemini', 'settings.json'));
    expect(gemini.hooks.BeforeAgent[0].hooks[0].timeout).toBe(60000);
    expect(gemini.hooks.AfterAgent).toHaveLength(1);
    expect(gemini.hooks.BeforeTool[0].matcher).toContain('write_file');

    const cursor = json(join(root, '.cursor', 'hooks.json'));
    expect(cursor.version).toBe(1);
    expect(cursor.hooks.beforeSubmitPrompt).toEqual([{ command: 'npx --no-install my-agent-undo hook --agent cursor' }]);
    expect(cursor.hooks.afterFileEdit).toHaveLength(1);
    expect(cursor.hooks.beforeShellExecution).toBeUndefined();
  });

  it('user scope writes to the home folder and only snapshots git repositories', () => {
    const home = tempDir();
    const [r] = installHooks(['claude-code'], { root: tempDir(), scope: 'user', home });
    expect(r?.file).toBe(join(home, '.claude', 'settings.json'));
    expect(json(r!.file).hooks.Stop[0].hooks[0].command).toBe('my-agent-undo hook --agent claude-code --git-only');
  });

  it('dry run writes nothing', () => {
    const root = tempDir();
    const [r] = installHooks(['cursor'], { root, dryRun: true });
    expect(r?.changed).toBe(true);
    expect(existsSync(join(root, '.cursor'))).toBe(false);
  });

  it('rejects unknown agents and broken JSON files', () => {
    const root = tempDir();
    expect(() => installHooks(['vim'], { root })).toThrow(/unknown agent/);
    mkdirSync(join(root, '.gemini'));
    writeFileSync(join(root, '.gemini', 'settings.json'), '[1,2]');
    expect(() => installHooks(['gemini-cli'], { root })).toThrow(/not a JSON object/);
  });
});

describe('commandOnPath', () => {
  it('finds a program on PATH and misses one that is not there', async () => {
    const { commandOnPath } = await import('../src/install/index.js');
    const dir = tempDir();
    writeFileSync(join(dir, 'my-agent-undo'), '#!/bin/sh\n');
    writeFileSync(join(dir, 'tool.CMD'), '@echo off\n');
    expect(commandOnPath('my-agent-undo', { PATH: dir }, 'linux')).toBe(true);
    expect(commandOnPath('nope-not-here --flag', { PATH: dir }, 'linux')).toBe(false);
    expect(commandOnPath('tool hook --agent x', { Path: dir, PATHEXT: '.EXE;.CMD' }, 'win32')).toBe(true);
    expect(commandOnPath(`"${join(dir, 'my-agent-undo')}" hook`, {}, 'linux')).toBe(true);
    expect(commandOnPath('', { PATH: dir }, 'linux')).toBe(false);
  });
});

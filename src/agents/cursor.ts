import { baseEvent, str } from './shared.js';
import type { AgentAdapter } from './types.js';

const EVENTS = new Set(['beforeSubmitPrompt', 'stop', 'afterFileEdit', 'beforeShellExecution', 'beforeReadFile', 'beforeMCPExecution']);

/**
 * Cursor `hooks.json` version 1: `beforeSubmitPrompt` (turn starts), `stop` (turn ends) and,
 * with `--per-tool`, `afterFileEdit` (a snapshot after each edit).
 * Docs checked: December 2026 (Cursor's docs now redirect to docs.grok.com; the format is unchanged).
 * My-Agent-Undo never registers permission hooks in Cursor, so it can never approve a command for you.
 */
export const cursor: AgentAdapter = {
  id: 'cursor',
  displayName: 'Cursor',
  detect: (p) => 'cursor_version' in p || EVENTS.has(str(p.hook_event_name) ?? ''),
  normalize(payload) {
    const base = baseEvent('cursor', payload);
    switch (base.event) {
      case 'beforeSubmitPrompt':
        return { ...base, action: 'turn-start', prompt: str(payload.prompt) };
      case 'stop':
        return { ...base, action: 'turn-end' };
      case 'afterFileEdit':
        return { ...base, action: 'after-edit', toolName: 'edit' };
      default:
        return base;
    }
  },
  passThrough(event) {
    if (event.event === 'beforeSubmitPrompt') return { stdout: JSON.stringify({ continue: true }), exitCode: 0 };
    return { stdout: '{}', exitCode: 0 };
  },
};

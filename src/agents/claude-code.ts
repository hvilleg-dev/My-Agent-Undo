import { baseEvent, SILENT, str, toolEvent } from './shared.js';
import type { AgentAdapter } from './types.js';

/**
 * Claude Code hooks: `UserPromptSubmit` (turn starts), `Stop` (turn ends) and,
 * with `--per-tool`, `PreToolUse` for tools that change files or run commands.
 * Docs checked: code.claude.com/docs/en/hooks, December 2026 (v2.1.x).
 * Printing nothing with exit code 0 lets Claude Code carry on unchanged
 * (on `UserPromptSubmit`, any text printed would be added to the prompt).
 */
export const claudeCode: AgentAdapter = {
  id: 'claude-code',
  displayName: 'Claude Code',
  // Claude Code is the fallback: other adapters are checked first.
  detect: () => true,
  normalize(payload) {
    const base = baseEvent('claude-code', payload);
    switch (base.event) {
      case 'UserPromptSubmit':
        return { ...base, action: 'turn-start', prompt: str(payload.prompt) };
      case 'Stop':
        return { ...base, action: 'turn-end' };
      case 'PreToolUse':
        return toolEvent(base, payload);
      default:
        return base;
    }
  },
  passThrough: () => SILENT,
};

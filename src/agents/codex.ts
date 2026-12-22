import { baseEvent, SILENT, str, toolEvent } from './shared.js';
import type { AgentAdapter } from './types.js';

/**
 * OpenAI Codex CLI hooks (`.codex/hooks.json`): `UserPromptSubmit`, `Stop`, `PreToolUse`.
 * Docs checked: Codex hooks docs, December 2026. Codex runs project hooks only for trusted
 * projects, after you approve them with `/hooks`.
 * Exit 0 with no output continues normally (plain text on `UserPromptSubmit` would become context).
 */
export const codex: AgentAdapter = {
  id: 'codex',
  displayName: 'OpenAI Codex CLI',
  detect: (p) => 'turn_id' in p || 'turnId' in p,
  normalize(payload) {
    const base = baseEvent('codex', payload);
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

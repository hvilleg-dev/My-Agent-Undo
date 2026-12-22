import { baseEvent, str, toolEvent } from './shared.js';
import type { AgentAdapter } from './types.js';

const EVENTS = new Set(['BeforeAgent', 'AfterAgent', 'BeforeTool', 'AfterTool', 'SessionStart', 'SessionEnd', 'BeforeModel', 'AfterModel']);

/**
 * Gemini CLI hooks (`.gemini/settings.json`): `BeforeAgent`, `AfterAgent`, `BeforeTool`.
 * Docs checked: geminicli.com/docs/hooks/reference, December 2026.
 * stdout must be pure JSON, and `{}` changes nothing. Never `decision: deny` on
 * `AfterAgent`: that would make Gemini retry the turn.
 */
export const geminiCli: AgentAdapter = {
  id: 'gemini-cli',
  displayName: 'Gemini CLI',
  detect: (p) => EVENTS.has(str(p.hook_event_name) ?? '') || 'mcp_context' in p,
  normalize(payload) {
    const base = baseEvent('gemini-cli', payload);
    switch (base.event) {
      case 'BeforeAgent':
        return { ...base, action: 'turn-start', prompt: str(payload.prompt) };
      case 'AfterAgent':
        return { ...base, action: 'turn-end' };
      case 'BeforeTool':
        return toolEvent(base, payload);
      default:
        return base;
    }
  },
  passThrough: () => ({ stdout: '{}', exitCode: 0 }),
};

// Small helpers for reading hook payloads.
// Adapted from secretguardian-hooks-core (same author, MIT), which reads the same agents' payloads.
import type { AgentEvent, SnapshotAction } from './types.js';

export type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/** Reads the `snake_case` or `camelCase` spelling of a field. */
export function field(o: Obj, snake: string): unknown {
  if (snake in o) return o[snake];
  const camel = snake.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return o[camel];
}

/** Common fields every adapter reads. */
export function baseEvent(agent: string, raw: Obj, action: SnapshotAction = 'ignore'): AgentEvent {
  const event = str(field(raw, 'hook_event_name')) ?? '';
  const roots = field(raw, 'workspace_roots');
  const cwd = str(field(raw, 'cwd')) ?? (Array.isArray(roots) ? str(roots[0]) : undefined) ?? process.cwd();
  const session = str(field(raw, 'session_id')) ?? str(field(raw, 'conversation_id'));
  const turn = str(field(raw, 'turn_id')) ?? str(field(raw, 'generation_id'));
  return { agent, event, action, cwd, session, turn, raw };
}

/** Tools that change files or run commands: worth a snapshot before they run. */
export const CHANGING_TOOLS = new Set([
  // Claude Code
  'Bash',
  'PowerShell',
  'Edit',
  'Write',
  'MultiEdit',
  'NotebookEdit',
  // Codex
  'apply_patch',
  'shell',
  'exec_command',
  'local_shell',
  'unified_exec',
  // Gemini CLI
  'run_shell_command',
  'write_file',
  'replace',
  'edit',
]);

/** Event for a `{tool_name, tool_input}` pre-tool payload: a snapshot only for tools that change things. */
export function toolEvent(base: AgentEvent, raw: Obj): AgentEvent {
  const toolName = str(field(raw, 'tool_name'));
  if (!toolName) return base;
  return { ...base, toolName, action: CHANGING_TOOLS.has(toolName) ? 'before-tool' : 'ignore' };
}

export const SILENT = { stdout: '', exitCode: 0 } as const;

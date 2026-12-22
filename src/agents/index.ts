import { claudeCode } from './claude-code.js';
import { codex } from './codex.js';
import { cursor } from './cursor.js';
import { geminiCli } from './gemini-cli.js';
import { isObj } from './shared.js';
import type { AgentAdapter, AgentEvent } from './types.js';

/** Registered adapters, in detection order (most specific first, Claude Code last). */
const registry: AgentAdapter[] = [cursor, geminiCli, codex, claudeCode];

export const BUILTIN_AGENTS = ['claude-code', 'codex', 'gemini-cli', 'cursor'] as const;

/** Adds an adapter (or replaces one with the same id). New adapters are detected before the fallback. */
export function registerAdapter(adapter: AgentAdapter): void {
  const i = registry.findIndex((a) => a.id === adapter.id);
  if (i >= 0) registry[i] = adapter;
  else registry.splice(registry.length - 1, 0, adapter);
}

export function listAdapters(): readonly AgentAdapter[] {
  return registry;
}

export function getAdapter(id: string): AgentAdapter {
  const a = registry.find((x) => x.id === id);
  if (!a) throw new Error(`unknown agent "${id}". Known: ${registry.map((x) => x.id).join(', ')}`);
  return a;
}

/** Guesses which agent sent a payload. Prefer `--agent`; this is the fallback. */
export function detectAgent(payload: unknown): string {
  const p = isObj(payload) ? payload : {};
  return (registry.find((a) => a.detect(p)) ?? claudeCode).id;
}

export function normalizeEvent(payload: unknown, agent: string = detectAgent(payload)): AgentEvent {
  return getAdapter(agent).normalize(isObj(payload) ? payload : {});
}

export type { AgentAdapter, AgentEvent, HookOutput, SnapshotAction } from './types.js';
export * as adapterHelpers from './shared.js';

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { detectAgent, getAdapter } from './agents/index.js';
import { isObj } from './agents/shared.js';
import type { AgentEvent, HookOutput } from './agents/types.js';
import { openStore, type Snapshot, StoreError, takeSnapshot, writeCursor } from './store.js';

export interface HookOptions {
  /** Agent that runs the hook. Guessed from the payload when left out. */
  agent?: string;
  /** Only snapshot inside git repositories (used for user-wide hooks, so plain folders are left alone). */
  gitOnly?: boolean;
}

export interface HookRun {
  output: HookOutput;
  event?: AgentEvent;
  snapshot?: Snapshot;
  created?: boolean;
  /** Why no snapshot was taken, or what went wrong. Never shown to the agent. */
  note?: string;
}

/** First line of the prompt, cut to a short label. */
export function promptLabel(prompt: string | undefined, max = 60): string | undefined {
  if (!prompt) return undefined;
  const line = prompt.replace(/\s+/g, ' ').trim();
  if (!line) return undefined;
  return line.length > max ? line.slice(0, max - 1) + '…' : line;
}

function logError(stateDir: string | undefined, message: string): void {
  if (!stateDir) return;
  try {
    mkdirSync(stateDir, { recursive: true });
    appendFileSync(join(stateDir, 'hook.log'), `${new Date().toISOString()} ${message}\n`);
  } catch {
    // Logging must never break the agent.
  }
}

/**
 * Handles one hook call: takes a snapshot when the event calls for one and returns
 * the reply that lets the agent carry on as if nothing happened. It never blocks
 * the agent and never fails: problems go to `<state>/hook.log`.
 */
export async function handleHook(payloadText: string, opts: HookOptions = {}): Promise<HookRun> {
  let payload: unknown = {};
  try {
    payload = JSON.parse(payloadText);
  } catch {
    // Not JSON: still answer in a way that does not block the agent.
  }
  const agentId = opts.agent ?? detectAgent(payload);
  let adapter;
  try {
    adapter = getAdapter(agentId);
  } catch (err) {
    return { output: { stdout: '', exitCode: 0 }, note: (err as Error).message };
  }
  const event = adapter.normalize(isObj(payload) ? payload : {});
  const output = adapter.passThrough(event);
  if (event.action === 'ignore') return { output, event, note: `nothing to do for ${event.event || 'this event'}` };

  let stateDir: string | undefined;
  try {
    const store = await openStore(event.cwd, { create: true, allowPrivate: !opts.gitOnly });
    stateDir = store.stateDir;
    const label =
      event.action === 'turn-start'
        ? store.config.recordPrompts
          ? promptLabel(event.prompt)
          : undefined
        : event.toolName;
    const { snapshot, created } = await takeSnapshot(store, {
      kind: event.action,
      agent: event.agent,
      session: event.session,
      turn: event.turn,
      label,
    });
    // New work happened: undo/redo start again from the newest snapshot.
    if (created) writeCursor(store, undefined);
    return { output, event, snapshot, created };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!(err instanceof StoreError)) logError(stateDir, `${event.agent} ${event.event}: ${message}`);
    return { output, event, note: message };
  }
}

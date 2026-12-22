/** What a hook event means for snapshots. */
export type SnapshotAction = 'turn-start' | 'turn-end' | 'before-tool' | 'after-edit' | 'ignore';

/** One agent's hook payload, in one shape for every agent. */
export interface AgentEvent {
  agent: string;
  /** Event name as the agent sent it (`UserPromptSubmit`, `beforeSubmitPrompt`, `BeforeAgent`...). */
  event: string;
  action: SnapshotAction;
  /** Working folder reported by the agent, or the process cwd. */
  cwd: string;
  session?: string;
  turn?: string;
  /** Prompt text, for `turn-start`. */
  prompt?: string;
  /** Tool name, for `before-tool` and `after-edit`. */
  toolName?: string;
  raw: Record<string, unknown>;
}

/** What the hook process prints and returns. */
export interface HookOutput {
  stdout: string;
  exitCode: number;
}

/**
 * One agent's hook protocol. To support a new agent, write one of these
 * (`npm run new:adapter <id>`) and register it in `src/agents/index.ts`.
 */
export interface AgentAdapter {
  /** Stable id used on the command line: `my-agent-undo hook --agent <id>`. */
  id: string;
  /** Human name, e.g. "Claude Code". */
  displayName: string;
  /** True when a payload clearly comes from this agent. Used only when `--agent` is not given. */
  detect(payload: Record<string, unknown>): boolean;
  /** Reads the agent's JSON payload. */
  normalize(payload: Record<string, unknown>): AgentEvent;
  /**
   * The reply that lets the agent carry on exactly as if no hook had run.
   * It must never approve anything on the person's behalf.
   */
  passThrough(event: AgentEvent): HookOutput;
}

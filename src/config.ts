import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Name of the optional config file at the top of the project. */
export const CONFIG_FILE = '.my-agent-undo.json';

export interface Config {
  /** Snapshots to keep; older ones are dropped automatically (default 200). */
  keep: number;
  /** `gc` drops snapshots older than this many days, except the newest one (default 30). */
  keepDays: number;
  /** Untracked files bigger than this are left out of snapshots (default 20). 0 turns the limit off. */
  maxFileSizeMB: number;
  /** Keep the first words of each prompt as the snapshot's label (default true). Labels stay on your disk. */
  recordPrompts: boolean;
  /** Extra glob patterns to leave out, on top of .gitignore. */
  exclude: string[];
}

export const DEFAULT_CONFIG: Config = {
  keep: 200,
  keepDays: 30,
  maxFileSizeMB: 20,
  recordPrompts: true,
  exclude: [],
};

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

/** Reads `.my-agent-undo.json` (if any) and the MY_AGENT_UNDO_* environment variables. */
export function loadConfig(root: string, env: NodeJS.ProcessEnv = process.env): Config {
  let file: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(root, CONFIG_FILE), 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) file = parsed as Record<string, unknown>;
  } catch {
    // No file, or not valid JSON: defaults.
  }
  const cfg: Config = {
    keep: num(file.keep, DEFAULT_CONFIG.keep),
    keepDays: num(file.keepDays, DEFAULT_CONFIG.keepDays),
    maxFileSizeMB: num(file.maxFileSizeMB, DEFAULT_CONFIG.maxFileSizeMB),
    recordPrompts: typeof file.recordPrompts === 'boolean' ? file.recordPrompts : DEFAULT_CONFIG.recordPrompts,
    exclude: Array.isArray(file.exclude) ? file.exclude.filter((x): x is string => typeof x === 'string' && x.length > 0) : [],
  };
  if (env.MY_AGENT_UNDO_NO_PROMPTS === '1') cfg.recordPrompts = false;
  if (env.MY_AGENT_UNDO_KEEP) cfg.keep = num(Number(env.MY_AGENT_UNDO_KEEP), cfg.keep);
  if (env.MY_AGENT_UNDO_MAX_FILE_MB) cfg.maxFileSizeMB = num(Number(env.MY_AGENT_UNDO_MAX_FILE_MB), cfg.maxFileSizeMB);
  return cfg;
}

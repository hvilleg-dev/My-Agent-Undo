import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';

export type Scope = 'project' | 'user';

export interface InstallOptions {
  /** Project folder (for `project` scope). */
  root: string;
  scope?: Scope;
  /** Also snapshot before each tool that changes files or runs commands (after each edit in Cursor). */
  perTool?: boolean;
  /** Command that runs My-Agent-Undo (default `my-agent-undo`). */
  command?: string;
  /** Claude Code only: write the shared `.claude/settings.json` instead of the personal `settings.local.json`. */
  shared?: boolean;
  /** Remove My-Agent-Undo's hooks instead of adding them. */
  remove?: boolean;
  /** Compute the change without writing it. */
  dryRun?: boolean;
  /** Home folder (tests). */
  home?: string;
  /** Codex home (tests); defaults to $CODEX_HOME or ~/.codex. */
  codexHome?: string;
}

export interface InstallResult {
  agent: string;
  file: string;
  changed: boolean;
  /** What the person still has to do, if anything. */
  note?: string;
  content: string;
}

type Json = Record<string, unknown>;

/** Marker that tells our hook entries apart from the person's own. */
export const MARKER = ' hook --agent ';

function readJson(file: string): Json {
  if (!existsSync(file)) return {};
  const text = readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${file} is not a JSON object`);
  return parsed as Json;
}

function isOurs(hook: unknown): boolean {
  if (!hook || typeof hook !== 'object') return false;
  const cmd = (hook as Json).command;
  return typeof cmd === 'string' && cmd.includes(MARKER) && /agent-undo/.test(cmd);
}

/** Removes our entries from a Claude/Codex/Gemini style `{ hooks: { Event: [{ matcher?, hooks: [...] }] } }` block. */
function stripGrouped(hooks: Json): void {
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = [];
    for (const g of groups) {
      if (g && typeof g === 'object' && Array.isArray((g as Json).hooks)) {
        const inner = ((g as Json).hooks as unknown[]).filter((h) => !isOurs(h));
        if (inner.length === 0) continue;
        kept.push({ ...(g as Json), hooks: inner });
      } else {
        kept.push(g);
      }
    }
    if (kept.length) hooks[event] = kept;
    else delete hooks[event];
  }
}

/** Removes our entries from Cursor's `{ hooks: { event: [{ command }] } }` block. */
function stripFlat(hooks: Json): void {
  for (const [event, list] of Object.entries(hooks)) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter((h) => !isOurs(h));
    if (kept.length) hooks[event] = kept;
    else delete hooks[event];
  }
}

function hooksBlock(doc: Json): Json {
  const h = doc.hooks;
  if (h && typeof h === 'object' && !Array.isArray(h)) return h as Json;
  const fresh: Json = {};
  doc.hooks = fresh;
  return fresh;
}

function finish(doc: Json): void {
  const h = doc.hooks;
  if (h && typeof h === 'object' && Object.keys(h).length === 0) delete doc.hooks;
}

interface Target {
  agent: string;
  file(o: InstallOptions): string;
  apply(doc: Json, cmd: string, o: InstallOptions): void;
  note?: (o: InstallOptions) => string | undefined;
}

const TOOL_MATCHERS = {
  claude: 'Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit',
  codex: 'Bash|apply_patch|shell|exec_command|local_shell|unified_exec',
  gemini: 'run_shell_command|write_file|replace|edit',
};

const home = (o: InstallOptions) => o.home ?? homedir();
// User-wide hooks run in every folder, so they only snapshot git repositories.
const sfx = (o: InstallOptions) => (o.scope === 'user' ? ' --git-only' : '');

export const TARGETS: Target[] = [
  {
    agent: 'claude-code',
    file: (o) =>
      o.scope === 'user'
        ? join(home(o), '.claude', 'settings.json')
        : join(o.root, '.claude', o.shared ? 'settings.json' : 'settings.local.json'),
    apply(doc, cmd, o) {
      const hooks = hooksBlock(doc);
      stripGrouped(hooks);
      if (o.remove) return finish(doc);
      const entry = { type: 'command', command: `${cmd} hook --agent claude-code${sfx(o)}`, timeout: 60 };
      const add = (event: string, group: Json) => {
        hooks[event] = [...((hooks[event] as unknown[]) ?? []), group];
      };
      add('UserPromptSubmit', { hooks: [entry] });
      add('Stop', { hooks: [entry] });
      if (o.perTool) add('PreToolUse', { matcher: TOOL_MATCHERS.claude, hooks: [entry] });
    },
  },
  {
    agent: 'codex',
    file: (o) => (o.scope === 'user' ? join(o.codexHome ?? process.env.CODEX_HOME ?? join(home(o), '.codex'), 'hooks.json') : join(o.root, '.codex', 'hooks.json')),
    apply(doc, cmd, o) {
      const hooks = hooksBlock(doc);
      stripGrouped(hooks);
      if (o.remove) return finish(doc);
      const entry = { type: 'command', command: `${cmd} hook --agent codex${sfx(o)}`, timeout: 60 };
      const add = (event: string, group: Json) => {
        hooks[event] = [...((hooks[event] as unknown[]) ?? []), group];
      };
      add('UserPromptSubmit', { hooks: [entry] });
      add('Stop', { hooks: [entry] });
      if (o.perTool) add('PreToolUse', { matcher: TOOL_MATCHERS.codex, hooks: [entry] });
    },
    note: (o) => (o.remove ? undefined : 'Codex runs new hooks only after you approve them: open Codex in this project and run /hooks.'),
  },
  {
    agent: 'gemini-cli',
    file: (o) => (o.scope === 'user' ? join(home(o), '.gemini', 'settings.json') : join(o.root, '.gemini', 'settings.json')),
    apply(doc, cmd, o) {
      const hooks = hooksBlock(doc);
      stripGrouped(hooks);
      if (o.remove) return finish(doc);
      const entry = { type: 'command', name: 'my-agent-undo', command: `${cmd} hook --agent gemini-cli${sfx(o)}`, timeout: 60000 };
      const add = (event: string, group: Json) => {
        hooks[event] = [...((hooks[event] as unknown[]) ?? []), group];
      };
      add('BeforeAgent', { hooks: [entry] });
      add('AfterAgent', { hooks: [entry] });
      if (o.perTool) add('BeforeTool', { matcher: TOOL_MATCHERS.gemini, hooks: [entry] });
    },
  },
  {
    agent: 'cursor',
    file: (o) => (o.scope === 'user' ? join(home(o), '.cursor', 'hooks.json') : join(o.root, '.cursor', 'hooks.json')),
    apply(doc, cmd, o) {
      if (doc.version === undefined) doc.version = 1;
      const hooks = hooksBlock(doc);
      stripFlat(hooks);
      if (o.remove) return finish(doc);
      const entry = { command: `${cmd} hook --agent cursor${sfx(o)}` };
      const add = (event: string) => {
        hooks[event] = [...((hooks[event] as unknown[]) ?? []), entry];
      };
      add('beforeSubmitPrompt');
      add('stop');
      if (o.perTool) add('afterFileEdit');
    },
  },
];

export const INSTALLABLE_AGENTS = TARGETS.map((t) => t.agent);

/** Adds (or with `remove`, takes out) My-Agent-Undo's hooks in each agent's config file. */
export function installHooks(agents: string[], o: InstallOptions): InstallResult[] {
  const results: InstallResult[] = [];
  const cmd = (o.command ?? 'my-agent-undo').trim();
  for (const agent of agents) {
    const target = TARGETS.find((t) => t.agent === agent);
    if (!target) throw new Error(`unknown agent "${agent}". Known: ${INSTALLABLE_AGENTS.join(', ')}`);
    const file = target.file(o);
    const before = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const doc = readJson(file);
    target.apply(doc, cmd, o);
    const content = JSON.stringify(doc, null, 2) + '\n';
    const unchanged = before === content || (o.remove && !before);
    if (!unchanged && !o.dryRun) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    results.push({ agent, file, changed: !unchanged, note: target.note?.(o), content });
  }
  return results;
}

/**
 * True when the first word of `command` can be run: a path that exists, or a program
 * found on `PATH` (with `PATHEXT` endings on Windows). Hooks fail quietly when it cannot,
 * so `init` uses this to warn early.
 */
export function commandOnPath(command: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): boolean {
  const first = command.trim().match(/^"([^"]+)"|^(\S+)/);
  const program = first?.[1] ?? first?.[2];
  if (!program) return false;
  const win = platform === 'win32';
  const exts = win ? ['', ...(env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)] : [''];
  const withExt = (base: string) => exts.some((e) => existsSync(base + e) || (win && existsSync(base + e.toLowerCase())));
  if (isAbsolute(program) || program.includes('/') || (win && program.includes('\\'))) return withExt(program);
  const pathVar = env.PATH ?? env.Path ?? '';
  const sep = win ? ';' : delimiter;
  return pathVar
    .split(sep)
    .filter(Boolean)
    .some((dir) => withExt(join(dir, program)));
}

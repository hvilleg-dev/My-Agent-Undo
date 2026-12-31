#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { formatChanges, formatList, ago, describe } from './format.js';
import { gitInherit } from './git.js';
import { handleHook } from './hook.js';
import { commandOnPath, INSTALLABLE_AGENTS, installHooks, type Scope } from './install/index.js';
import { clearAll, currentPosition, gc, redo, resolveSnapshot, restoreSnapshot, type RestoreResult, undo } from './restore.js';
import { listSnapshots, openStore, readCursor, storeEnv, StoreError, takeSnapshot, writeCursor, writeWorktreeTree } from './store.js';

const HELP = `My-Agent-Undo: per-turn undo and redo for AI coding agents.

Usage: my-agent-undo <command> [options]

Setup
  init [--agent <ids>] [--per-tool] [--scope project|user] [--shared] [--command <cmd>] [--dry-run]
                         Add hooks for claude-code, codex, gemini-cli, cursor (comma list or "all").
                         Without --agent: the agents this project already has a config folder for.
  uninstall [--agent <ids>] [--scope project|user]
                         Remove My-Agent-Undo's hooks (your other hooks stay).

Everyday
  list [--limit <n>] [--json]   Snapshots, newest first (→ marks where your files are now).
  diff [<a>] [<b>] [--stat] [-- <paths>]
                         What changed: snapshot <a> vs your files now (default #1), or <a> vs <b>.
  undo [<steps>]         Go back to before the agent's last change.
  redo [<steps>]         Go forward again after an undo.
  restore <snapshot> [--dry-run] [-- <paths>]
                         Make your files match a snapshot (or just some paths).
  snap [<label>]         Take a snapshot now.

Housekeeping
  status                 Where snapshots are stored and how many there are.
  gc [--keep <n>] [--days <n>] [--dry-run]
                         Drop old snapshots (defaults: keep 200, 30 days).
  clear --yes            Delete every snapshot of this folder.

Agents run this one for you:
  hook --agent <id> [--git-only]   Reads the agent's hook JSON on stdin.

<snapshot> is a list number (1 = newest), an id or an id prefix.
Global: -C, --cwd <dir>  run as if started in <dir>.   -h, --help   -v, --version

Undo never touches commits, branches, the staging area or ignored files, and it
always saves your current files first, so every restore can be undone too.`;

function version(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const p of [join(here, '..', 'package.json'), join(here, '..', '..', 'package.json')]) {
      if (existsSync(p)) return (JSON.parse(readFileSync(p, 'utf8')) as { version: string }).version;
    }
  } catch {
    // fall through
  }
  return '0.0.0';
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  return Buffer.concat(chunks).toString('utf8');
}

function printRestore(res: RestoreResult, verb: string): void {
  console.log(`${verb} snapshot ${res.target.id} (${describe(res.target)}, ${ago(res.target.time)}).`);
  console.log(formatChanges(res.changes));
  if (res.safety) console.log(`Your files before this were saved as ${res.safety.id}; run \`my-agent-undo redo\` or restore it to come back.`);
  if (res.skipped.length) console.log(`Not restored (submodules or folders in the way): ${res.skipped.join(', ')}`);
}

function agentsFrom(value: string | undefined, root: string): string[] {
  if (value === 'all') return [...INSTALLABLE_AGENTS];
  if (value) return value.split(',').map((s) => s.trim()).filter(Boolean);
  const found: string[] = [];
  if (existsSync(join(root, '.claude'))) found.push('claude-code');
  if (existsSync(join(root, '.codex'))) found.push('codex');
  if (existsSync(join(root, '.gemini'))) found.push('gemini-cli');
  if (existsSync(join(root, '.cursor'))) found.push('cursor');
  return found;
}

export async function main(argv: string[]): Promise<number> {
  const dash = argv.indexOf('--');
  const paths = dash >= 0 ? argv.slice(dash + 1) : [];
  const args = dash >= 0 ? argv.slice(0, dash) : argv;
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      cwd: { type: 'string', short: 'C' },
      agent: { type: 'string' },
      'git-only': { type: 'boolean' },
      'per-tool': { type: 'boolean' },
      scope: { type: 'string' },
      shared: { type: 'boolean' },
      command: { type: 'string' },
      'dry-run': { type: 'boolean' },
      limit: { type: 'string' },
      json: { type: 'boolean' },
      stat: { type: 'boolean' },
      keep: { type: 'string' },
      days: { type: 'string' },
      yes: { type: 'boolean', short: 'y' },
    },
  });
  const [cmd, ...rest] = positionals;
  if (values.version) {
    console.log(version());
    return 0;
  }
  if (values.help || !cmd || cmd === 'help') {
    console.log(HELP);
    return cmd || values.help ? 0 : 1;
  }
  const cwd = resolve(values.cwd ?? process.cwd());

  switch (cmd) {
    case 'hook': {
      const run = await handleHook(await readStdin(), { agent: values.agent, gitOnly: values['git-only'] });
      if (run.output.stdout) process.stdout.write(run.output.stdout + '\n');
      return run.output.exitCode;
    }

    case 'init':
    case 'uninstall': {
      const remove = cmd === 'uninstall';
      const scope = (values.scope ?? 'project') as Scope;
      if (scope !== 'project' && scope !== 'user') throw new StoreError('--scope must be "project" or "user"');
      let root = cwd;
      if (scope === 'project') {
        try {
          root = (await openStore(cwd, { allowPrivate: true })).root;
        } catch {
          root = cwd;
        }
      }
      const agents = agentsFrom(values.agent, root);
      if (agents.length === 0) {
        console.error(`No agent config folder found here. Name the agents: --agent ${INSTALLABLE_AGENTS.join(',')} (or --agent all).`);
        return 1;
      }
      const results = installHooks(agents, {
        root,
        scope,
        perTool: values['per-tool'],
        command: values.command,
        shared: values.shared,
        remove,
        dryRun: values['dry-run'],
      });
      for (const r of results) {
        const state = r.changed
          ? values['dry-run']
            ? 'would update'
            : remove
              ? 'removed hooks from'
              : 'updated'
          : remove
            ? 'no My-Agent-Undo hooks in'
            : 'already up to date:';
        console.log(`${r.agent.padEnd(11)} ${state} ${r.file}`);
        if (values['dry-run'] && r.changed) console.log(r.content);
        if (r.note && r.changed) console.log(`            ${r.note}`);
      }
      if (!remove && !values['dry-run']) {
        console.log('\nDone. A snapshot is taken when each agent turn starts and ends. Try: my-agent-undo list');
        const command = values.command ?? 'my-agent-undo';
        if (!commandOnPath(command)) {
          console.log(
            `\nHeads up: "${command.split(' ')[0]}" is not on your PATH, so the agents cannot run the hooks yet.` +
              '\nInstall it globally (npm install -g my-agent-undo) or run init again with' +
              '\n--command "npx --no-install my-agent-undo" (or the full path to dist/cli.js).',
          );
        }
      }
      return 0;
    }

    case 'list': {
      const store = await openStore(cwd);
      const pos = await currentPosition(store);
      const limit = values.limit ? Number(values.limit) : 20;
      const shown = limit > 0 ? pos.snaps.slice(0, limit) : pos.snaps;
      if (values.json) {
        console.log(JSON.stringify({ root: store.root, current: pos.index + 1 || null, snapshots: shown.map((s, i) => ({ n: i + 1, ...s })) }, null, 2));
        return 0;
      }
      console.log(formatList(shown, pos.index < shown.length ? pos.index : -2));
      if (pos.snaps.length > shown.length) console.log(`  … ${pos.snaps.length - shown.length} older (use --limit 0 to see all)`);
      return 0;
    }

    case 'diff': {
      const store = await openStore(cwd);
      const snaps = await listSnapshots(store);
      if (snaps.length === 0) {
        console.log('No snapshots yet.');
        return 0;
      }
      const a = resolveSnapshot(snaps, rest[0] ?? '1');
      const b = rest[1] ? resolveSnapshot(snaps, rest[1]).tree : (await writeWorktreeTree(store)).tree;
      const gitArgs = ['--no-pager', '-c', 'color.ui=auto', '-c', 'core.autocrlf=false', 'diff', values.stat ? '--stat' : '--patch', a.tree, b];
      if (paths.length) gitArgs.push('--', ...paths.map((p) => `:(literal)${p}`));
      return gitInherit(gitArgs, { cwd: store.root, env: storeEnv(store) });
    }

    case 'restore': {
      const spec = rest[0];
      if (!spec) throw new StoreError('which snapshot? e.g. `my-agent-undo restore 3` (see `my-agent-undo list`)');
      const store = await openStore(cwd);
      const target = resolveSnapshot(await listSnapshots(store), spec);
      const res = await restoreSnapshot(store, target, { paths, dryRun: values['dry-run'] });
      if (values['dry-run']) {
        console.log(`Restoring ${target.id} would change:`);
        console.log(formatChanges(res.changes, 200));
        return 0;
      }
      printRestore(res, 'Restored');
      return 0;
    }

    case 'undo':
    case 'redo': {
      const steps = rest[0] ? Number(rest[0]) : 1;
      if (!Number.isInteger(steps) || steps < 1) throw new StoreError('steps must be a whole number, 1 or more');
      const store = await openStore(cwd);
      const res = cmd === 'undo' ? await undo(store, steps) : await redo(store, steps);
      if (!res) {
        console.log(cmd === 'undo' ? 'Nothing to undo: no earlier snapshot differs from your files.' : 'Nothing to redo.');
        return 0;
      }
      printRestore(res, cmd === 'undo' ? 'Went back to' : 'Went forward to');
      return 0;
    }

    case 'snap': {
      const store = await openStore(cwd, { create: true });
      const { snapshot, created, skipped } = await takeSnapshot(store, { kind: 'manual', label: rest.join(' ') || undefined });
      if (created) writeCursor(store, undefined);
      console.log(created ? `Saved snapshot ${snapshot.id}.` : `Nothing changed since snapshot ${snapshot.id}.`);
      if (skipped.length) console.log(`Left out (bigger than maxFileSizeMB): ${skipped.join(', ')}`);
      return 0;
    }

    case 'status': {
      const store = await openStore(cwd);
      const snaps = await listSnapshots(store);
      console.log(`Folder:    ${store.root}`);
      console.log(`Stored in: ${store.mode === 'repo' ? `${store.gitDir} (one hidden ref: ${store.catalogRef})` : store.gitDir}`);
      console.log(`Snapshots: ${snaps.length}${snaps[0] ? `, newest ${ago(snaps[0].time)}` : ''}`);
      const cursor = readCursor(store);
      if (cursor) console.log(`Last undo/redo went to: ${cursor}`);
      const c = store.config;
      console.log(`Settings:  keep ${c.keep}, ${c.keepDays} days, files up to ${c.maxFileSizeMB} MB, prompt labels ${c.recordPrompts ? 'on' : 'off'}`);
      return 0;
    }

    case 'gc': {
      const store = await openStore(cwd);
      const res = await gc(store, {
        keep: values.keep !== undefined ? Number(values.keep) : undefined,
        keepDays: values.days !== undefined ? Number(values.days) : undefined,
        dryRun: values['dry-run'],
      });
      console.log(`${values['dry-run'] ? 'Would remove' : 'Removed'} ${res.removed.length} snapshot(s); ${res.kept} kept.`);
      return 0;
    }

    case 'clear': {
      if (!values.yes) {
        console.error('This deletes every snapshot of this folder. Run again with --yes to confirm.');
        return 1;
      }
      const store = await openStore(cwd);
      console.log(`Deleted ${await clearAll(store)} snapshot(s).`);
      return 0;
    }

    default:
      console.error(`Unknown command "${cmd}". Run my-agent-undo --help.`);
      return 1;
  }
}

const invokedDirectly = (() => {
  try {
    const self = fileURLToPath(import.meta.url);
    const argv1 = process.argv[1] ? resolve(process.argv[1]) : '';
    return argv1 === self || argv1.endsWith('my-agent-undo') || argv1.endsWith('agent-undo') || argv1.endsWith('cli.js');
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      // A hook must never get in the agent's way, whatever happens.
      if (process.argv.includes('hook')) {
        process.exitCode = 0;
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`my-agent-undo: ${msg}`);
      process.exitCode = 1;
    },
  );
}

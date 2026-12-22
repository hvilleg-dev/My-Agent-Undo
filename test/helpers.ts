import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function tempDir(prefix = 'mau-'): string {
  return realpathSync(mkdtempSync(join(tmpdir(), prefix)));
}

export function sh(cwd: string, ...args: string[]): string {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return execFileSync('git', args, { cwd, env, encoding: 'utf8' });
}

/** A fresh git repository with one commit (a.txt = "one"). */
export function makeRepo(opts: { commit?: boolean } = {}): string {
  const dir = tempDir();
  sh(dir, 'init', '-q', '-b', 'main');
  sh(dir, 'config', 'user.email', 'test@example.com');
  sh(dir, 'config', 'user.name', 'Test');
  sh(dir, 'config', 'core.autocrlf', 'false');
  write(dir, 'a.txt', 'one\n');
  if (opts.commit !== false) {
    sh(dir, 'add', 'a.txt');
    sh(dir, 'commit', '-q', '-m', 'init');
  }
  return dir;
}

export function write(root: string, rel: string, content: string): void {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
}

export function read(root: string, rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

const here = dirname(fileURLToPath(import.meta.url));

/** A hook payload fixture with `__CWD__` replaced. */
export function fixture(agent: string, name: string, cwd: string): string {
  const text = readFileSync(join(here, 'fixtures', agent, `${name}.json`), 'utf8');
  return text.replaceAll('__CWD__', cwd.replaceAll('\\', '\\\\'));
}

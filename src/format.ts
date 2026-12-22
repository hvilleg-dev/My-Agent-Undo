import type { FileChange } from './restore.js';
import type { Snapshot } from './store.js';

export function ago(seconds: number, now = Date.now() / 1000): string {
  const d = Math.max(0, Math.round(now - seconds));
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86400)}d ago`;
}

const KIND: Record<string, string> = {
  'turn-start': 'before turn',
  'turn-end': 'after turn',
  'before-tool': 'before tool',
  'after-edit': 'after edit',
  manual: 'manual',
  'pre-restore': 'saved before restore',
};

export function describe(s: Snapshot): string {
  const kind = KIND[s.meta.kind] ?? s.meta.kind;
  const label = s.meta.label ? `: ${s.meta.label}` : '';
  return `${kind}${label}`;
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

/** One line per snapshot; `current` marks where the working folder is now. */
export function formatList(snaps: Snapshot[], current: number, now = Date.now() / 1000): string {
  if (snaps.length === 0) return 'No snapshots yet. They appear after your agent\'s next turn, or run `my-agent-undo snap`.';
  const width = String(snaps.length).length;
  const lines = snaps.map((s, i) => {
    const mark = i === current ? '→' : ' ';
    return `${mark} ${pad(String(i + 1), width)}  ${pad(ago(s.time, now), 8)}  ${pad(s.meta.agent ?? '-', 11)}  ${describe(s)}  [${s.id}]`;
  });
  if (current < 0) lines.unshift(`→ ${pad('', width)}  now       (unsaved changes)`);
  return lines.join('\n');
}

export function formatChanges(changes: FileChange[], max = 30): string {
  if (changes.length === 0) return '  (no file changes)';
  const words: Record<string, string> = { A: 'restored', M: 'changed', D: 'removed', T: 'type changed' };
  const lines = changes.slice(0, max).map((c) => `  ${pad(words[c.status] ?? c.status, 12)} ${c.path}`);
  if (changes.length > max) lines.push(`  … and ${changes.length - max} more`);
  return lines.join('\n');
}

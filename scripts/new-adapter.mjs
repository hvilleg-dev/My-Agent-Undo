#!/usr/bin/env node
// Scaffolds a new agent adapter: `npm run new:adapter <agent-id> ["Display Name"]`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, name = id] = process.argv.slice(2);
if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) {
  console.error('Usage: npm run new:adapter <agent-id> ["Display Name"]   (id: lower case, digits and dashes)');
  process.exit(1);
}
const camel = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const fill = (t) => t.replaceAll('__ID__', id).replaceAll('__CAMEL__', camel).replaceAll('__NAME__', name);
const tmpl = (f) => readFileSync(join(root, 'templates', 'adapter', f), 'utf8');

const files = [
  [join(root, 'src', 'agents', `${id}.ts`), fill(tmpl('adapter.ts.tmpl'))],
  [join(root, 'test', 'fixtures', id, 'turn-start.json'), fill(tmpl('fixture.json.tmpl'))],
  [join(root, 'test', `adapter-${id}.test.ts`), fill(tmpl('adapter.test.ts.tmpl'))],
];
for (const [file] of files) {
  if (existsSync(file)) {
    console.error(`Already exists: ${file}`);
    process.exit(1);
  }
}
for (const [file, content] of files) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(`created ${file.slice(root.length + 1)}`);
}
console.log(`
Next:
  1. Fill in the TODOs in src/agents/${id}.ts from the agent's hook docs.
  2. Replace test/fixtures/${id}/turn-start.json with a real payload.
  3. Register it in src/agents/index.ts (import, add to the registry before claudeCode).
  4. Optional: teach \`init\` to write its config in src/install/index.ts.
  5. npm test`);

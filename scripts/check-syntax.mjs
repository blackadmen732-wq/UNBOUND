#!/usr/bin/env node
// UNBOUND · scripts/check-syntax.mjs — parse every shipped script with Node (no dependencies).
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0;
for (const dir of ['shared', 'content', 'background', 'popup', 'options', 'test-pages', 'scripts']) {
  for (const f of readdirSync(join(ROOT, dir))) {
    const p = join(ROOT, dir, f);
    if (!statSync(p).isFile() || !/\.m?js$/.test(f)) continue;
    try { execFileSync(process.execPath, ['--check', p], { stdio: 'pipe' }); } catch (e) { bad++; console.error('syntax error in', dir + '/' + f, String(e.stderr)); }
  }
}
console.log(bad ? bad + ' file(s) failed' : 'all scripts parse');
process.exit(bad ? 1 : 0);

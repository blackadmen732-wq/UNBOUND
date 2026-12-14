#!/usr/bin/env node
/*
 * UNBOUND · scripts/build.mjs — one code base, every browser.
 *
 *   node scripts/build.mjs            -> dist/chrome, dist/edge, dist/firefox, dist/safari
 *   node scripts/build.mjs --zip      -> also dist/unbound-<target>-<version>.zip (needs `zip`)
 *
 * The source folder IS the Chrome build (load it unpacked as it is). The
 * other targets differ only in manifest.json, because browsers disagree on
 * how a Manifest V3 background script is declared:
 *
 *   Chrome / Edge : "background": { "service_worker": ... }
 *   Firefox       : "background": { "scripts": [...] } + a gecko add-on id
 *   Safari (Mac + iPhone/iPad): "background": { "scripts": [...], "persistent": false }
 *                   (iOS requires a non-persistent background)
 *
 * The background file itself is the same everywhere (see the importScripts
 * guard at the top of background/service-worker.js). No dependencies.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SHIP = ['manifest.json', 'background', 'content', 'shared', 'popup', 'options', 'icons', 'assets'];
const base = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
const bgScripts = ['shared/api.js', 'shared/profiles.js', base.background.service_worker];

const targets = {
  chrome: (m) => m,
  edge: (m) => m,
  firefox: (m) => {
    m.background = { scripts: bgScripts };
    m.browser_specific_settings = {
      gecko: {
        id: 'unbound@unbound-extension',
        strict_min_version: '126.0', // first Firefox with CSS zoom, used by the text-size feature
        data_collection_permissions: { required: ['none'] }
      }
    };
    return m;
  },
  safari: (m) => {
    m.background = { scripts: bgScripts, persistent: false };
    return m;
  }
};

const wantZip = process.argv.includes('--zip');
rmSync(DIST, { recursive: true, force: true });
for (const [name, transform] of Object.entries(targets)) {
  const out = join(DIST, name);
  mkdirSync(out, { recursive: true });
  for (const item of SHIP) cpSync(join(ROOT, item), join(out, item), { recursive: true });
  const manifest = transform(JSON.parse(JSON.stringify(base)));
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  if (wantZip) {
    const zipName = `unbound-${name}-${base.version}.zip`;
    try {
      execFileSync('zip', ['-qr', join(DIST, zipName), '.'], { cwd: out });
      console.log('packed', zipName);
    } catch (e) {
      console.warn('zip not available; skipped', zipName);
    }
  }
  console.log('built', name, existsSync(join(out, 'manifest.json')) ? 'ok' : 'FAILED');
}

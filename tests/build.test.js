/* UNBOUND build tests: every browser target gets a valid manifest. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');

test('build produces Chrome, Edge, Firefox and Safari folders with the right background setup', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { stdio: 'pipe' });
  const read = (t) => JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', t, 'manifest.json'), 'utf8'));
  assert.equal(read('chrome').background.service_worker, 'background/service-worker.js');
  assert.equal(read('edge').background.service_worker, 'background/service-worker.js');
  const ff = read('firefox');
  assert.deepEqual(ff.background.scripts, ['shared/api.js', 'shared/profiles.js', 'background/service-worker.js']);
  assert.ok(ff.browser_specific_settings.gecko.id);
  const sf = read('safari');
  assert.equal(sf.background.persistent, false, 'iOS needs a non-persistent background');
  for (const t of ['chrome', 'edge', 'firefox', 'safari']) {
    const m = read(t);
    for (const f of m.content_scripts[0].js) assert.ok(fs.existsSync(path.join(ROOT, 'dist', t, f)), t + ' missing ' + f);
    assert.ok(fs.existsSync(path.join(ROOT, 'dist', t, 'popup/popup.html')));
  }
});

/*
 * UNBOUND · test-pages/demo-harness.js
 *
 * Lets anyone try UNBOUND on the test pages WITHOUT installing the extension:
 * open a test page with ?demo in the address. The harness provides a small
 * in-memory stand-in for the browser's extension storage, loads the real
 * engine files from ../shared and ../content, and adds a demo bar to pick
 * profiles. The engine code is exactly the code the extension ships.
 *
 * Without ?demo this file does nothing, so it never interferes with the
 * installed extension.
 */
(function () {
  'use strict';
  if (!/[?&]demo\b/.test(location.search)) return;

  // ---- in-memory extension API (storage + runtime) ------------------
  const listeners = [];
  function makeArea(name) {
    const data = {};
    return {
      get(key, cb) { const out = {}; if (key in data) out[key] = JSON.parse(JSON.stringify(data[key])); cb ? cb(out) : null; return cb ? undefined : Promise.resolve(out); },
      set(obj, cb) {
        const changes = {};
        Object.keys(obj).forEach((k) => { changes[k] = { oldValue: data[k], newValue: obj[k] }; data[k] = JSON.parse(JSON.stringify(obj[k])); });
        listeners.forEach((fn) => fn(changes, name));
        cb ? cb() : null; return cb ? undefined : Promise.resolve();
      }
    };
  }
  window.chrome = window.chrome || {};
  window.chrome.storage = { sync: makeArea('sync'), local: makeArea('local'), onChanged: { addListener: (fn) => listeners.push(fn) } };
  window.chrome.runtime = { id: 'demo', sendMessage() { return Promise.resolve(); }, onMessage: { addListener() {} }, getURL: (p) => '../' + p };

  const files = ['shared/api.js', 'shared/profiles.js', 'content/atlas.js', 'content/prism.js', 'content/guard.js',
    'content/morph.js', 'content/bridge.js', 'content/echo.js', 'content/sync.js', 'content/main.js'];

  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = '../content/unbound.css';
  document.head.appendChild(css);

  function load(i) {
    if (i >= files.length) return buildBar();
    const s = document.createElement('script');
    s.src = '../' + files[i];
    s.onload = () => load(i + 1);
    document.body.appendChild(s);
  }

  function buildBar() {
    const U = window.UNBOUND;
    const bar = document.createElement('div');
    bar.setAttribute('data-unbound-ui', 'demo');
    bar.style.cssText = 'display:block;position:sticky;top:0;z-index:2147483640;background:#000;color:#fff;padding:10px 14px;font:14px system-ui,sans-serif;';
    bar.innerHTML = '<strong style="font-size:16px;margin-right:10px">UNBOUND demo</strong>' +
      '<span id="ub-demo-report" aria-live="polite" style="margin-right:10px"></span>' +
      '<div id="ub-demo-profiles" role="group" aria-label="Profiles" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>';
    document.body.insertBefore(bar, document.body.firstChild);
    const box = bar.querySelector('#ub-demo-profiles');
    const pre = (location.search.match(/profiles=([\w,]+)/) || [])[1];
    const chosen = new Set(pre ? pre.split(',') : []);
    U.PROFILES.forEach((p) => {
      const l = document.createElement('label');
      l.style.cssText = 'display:inline-flex;gap:6px;align-items:center;border:1px solid #fff;border-radius:999px;padding:6px 10px;cursor:pointer;min-height:36px';
      l.innerHTML = '<input type="checkbox"> ';
      l.appendChild(document.createTextNode(p.name));
      const cb = l.querySelector('input');
      cb.checked = chosen.has(p.id);
      cb.addEventListener('change', () => { if (cb.checked) chosen.add(p.id); else chosen.delete(p.id); push(); });
      box.appendChild(l);
    });
    function push() {
      U.api.set('settings', Object.assign({}, U.DEFAULT_SETTINGS, { profiles: Array.from(chosen) })).then(report);
    }
    function report() {
      setTimeout(() => {
        const r = U.state.report;
        if (r) bar.querySelector('#ub-demo-report').textContent = r.totalBarriers + ' barriers found, ' + r.totalFixes + ' changes made';
      }, 60);
    }
    push();
  }

  window.UNBOUND = window.UNBOUND || {};
  load(0);
})();

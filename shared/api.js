/*
 * UNBOUND · shared/api.js
 *
 * One small shim so the same code runs in Chrome, Edge, Firefox and Safari.
 *
 * Why: Chrome and Edge expose `chrome.*`; Firefox and Safari expose
 * `browser.*` (and also `chrome.*` for compatibility). Every UNBOUND file
 * talks to `UNBOUND.api` instead, so there is exactly one place to change if
 * a browser behaves differently.
 *
 * Storage decision: settings live in `storage.sync` so a person's profile
 * follows them to every device signed in to the same browser account. If a
 * browser has no sync area (older Safari, some test setups) we fall back to
 * `storage.local` so nothing breaks.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  const ext =
    (typeof root.browser !== 'undefined' && root.browser.runtime && root.browser) ||
    (typeof root.chrome !== 'undefined' && root.chrome.runtime && root.chrome) ||
    null;

  function area(name) {
    if (!ext || !ext.storage) return null;
    return ext.storage[name] || ext.storage.local || null;
  }

  // Promise wrapper that works whether the browser's API returns promises
  // (Firefox, Safari, modern Chrome) or only takes callbacks (older Chrome).
  function call(target, method, ...args) {
    return new Promise((resolve, reject) => {
      try {
        let settled = false;
        const maybe = target[method](...args, (result) => {
          settled = true;
          const err = ext && ext.runtime && ext.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve(result);
        });
        if (maybe && typeof maybe.then === 'function') {
          maybe.then((r) => { if (!settled) resolve(r); }, reject);
        }
      } catch (e) {
        reject(e);
      }
    });
  }

  UNBOUND.api = {
    ext,
    available: !!ext,
    async get(key, fallback, which = 'sync') {
      const a = area(which);
      if (!a) return fallback;
      const out = await call(a, 'get', key);
      return out && key in out ? out[key] : fallback;
    },
    async set(key, value, which = 'sync') {
      const a = area(which);
      if (!a) return;
      await call(a, 'set', { [key]: value });
    },
    onChanged(fn) {
      if (ext && ext.storage && ext.storage.onChanged) ext.storage.onChanged.addListener(fn);
    },
    onMessage(fn) {
      if (ext && ext.runtime && ext.runtime.onMessage) ext.runtime.onMessage.addListener(fn);
    },
    sendMessage(msg) {
      if (!ext || !ext.runtime || !ext.runtime.sendMessage) return Promise.resolve(null);
      return call(ext.runtime, 'sendMessage', msg).catch(() => null);
    },
    assetUrl(path) {
      return ext && ext.runtime && ext.runtime.getURL ? ext.runtime.getURL(path) : path;
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

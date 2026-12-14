/*
 * UNBOUND engine tests. Run with:  npm install && npm test
 *
 * Loads the REAL content scripts, in manifest order, into a jsdom browser
 * window on the clinic test page, with a small in-memory stand-in for the
 * extension storage API. Then checks, profile by profile, that each fix
 * happens, that GUARD protects private fields, that SYNC adapts content added
 * later, and that switching everything off restores the page exactly.
 *
 * jsdom has no layout engine, so size and contrast checks that need real
 * rendering are covered by the browser checklist in docs/TESTING.md.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const SCRIPTS = manifest.content_scripts[0].js;
const CLINIC = fs.readFileSync(path.join(ROOT, 'test-pages/clinic.html'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeExtension(win) {
  const listeners = [];
  const area = (name) => {
    const data = {};
    return {
      data,
      get: (key) => Promise.resolve(key in data ? { [key]: JSON.parse(JSON.stringify(data[key])) } : {}),
      set: (obj) => {
        const changes = {};
        for (const k of Object.keys(obj)) { changes[k] = { oldValue: data[k], newValue: obj[k] }; data[k] = JSON.parse(JSON.stringify(obj[k])); }
        listeners.forEach((fn) => fn(changes, name));
        return Promise.resolve();
      }
    };
  };
  const sent = [];
  win.chrome = {
    storage: { sync: area('sync'), local: area('local'), onChanged: { addListener: (fn) => listeners.push(fn) } },
    runtime: { id: 'test', sendMessage: (m) => { sent.push(m); return Promise.resolve(); }, onMessage: { addListener() {} }, getURL: (p) => p }
  };
  return { sent };
}

function load(html, opts) {
  opts = opts || {};
  const dom = new JSDOM(html || CLINIC, {
    url: 'https://clinic.example/book',
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const win = dom.window;
  win.alerts = [];
  win.alert = (m) => win.alerts.push(m);
  win.HTMLMediaElement.prototype.pause = function () { this._paused = true; };
  const ext = fakeExtension(win);
  win.UNBOUND = { autostart: false };
  const css = fs.readFileSync(path.join(ROOT, 'content/unbound.css'), 'utf8');
  const style = win.document.createElement('style');
  style.textContent = css;
  win.document.head.appendChild(style);
  for (const f of SCRIPTS) win.eval(fs.readFileSync(path.join(ROOT, f), 'utf8') + '\n//# sourceURL=' + f);
  const U = win.UNBOUND;
  const apply = (profiles, extra) => U.engine.applySettings(Object.assign({}, U.DEFAULT_SETTINGS, { profiles }, extra || {}), 'change');
  return { dom, win, doc: win.document, U, apply, ext };
}

// ---------------------------------------------------------------------------
test('manifest is valid MV3 and every file it names exists', () => {
  assert.equal(manifest.manifest_version, 3);
  const files = [
    ...SCRIPTS, ...manifest.content_scripts[0].css, manifest.background.service_worker,
    manifest.action.default_popup, manifest.options_ui.page, ...Object.values(manifest.icons),
    ...manifest.web_accessible_resources[0].resources
  ];
  for (const f of files) assert.ok(fs.existsSync(path.join(ROOT, f)), 'missing ' + f);
  assert.deepEqual(manifest.permissions, ['storage'], 'only the storage permission is requested');
});

test('no remote code: no script loads from the network', () => {
  const htmls = ['popup/popup.html', 'options/options.html'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'));
  for (const h of htmls) assert.ok(!/<script[^>]+src=["']https?:/i.test(h));
  for (const f of SCRIPTS) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/\bfetch\(|XMLHttpRequest|eval\(/.test(src), f + ' must not fetch or eval');
  }
});

test('profiles: 12 groups, union of features, overrides, per-site off, GUARD always on', () => {
  const { U } = load();
  assert.equal(U.PROFILES.length, 12);
  for (const p of U.PROFILES) for (const f of p.features) assert.ok(f in U.FEATURES, p.id + ' uses unknown feature ' + f);
  const on = U.resolveFeatures({ profiles: ['tremor', 'deaf'] });
  assert.ok(on.has('bigTargets') && on.has('tremorGuard') && on.has('captions') && on.has('guard'));
  const over = U.resolveFeatures({ profiles: ['tremor'], overrides: { tremorGuard: false, readAloud: true } });
  assert.ok(!over.has('tremorGuard') && over.has('readAloud'));
  assert.equal(U.resolveFeatures({ profiles: ['tremor'], disabledSites: ['a.com'] }, 'a.com').size, 0);
  assert.equal(U.resolveFeatures({ profiles: ['tremor'], enabled: false }).size, 0);
  assert.ok(U.resolveFeatures({ profiles: [], overrides: { guard: false } }).has('guard'));
});

test('ATLAS + PRISM find the barriers built into the clinic page', () => {
  const { U, doc } = load();
  const model = U.atlas.scan(doc);
  const a = U.prism.analyse(model, doc);
  for (const type of ['missing-lang', 'no-headings', 'img-no-alt', 'field-no-label', 'fake-button', 'no-captions', 'autoplay', 'color-only']) {
    assert.ok(a.counts[type] > 0, 'expected barrier ' + type);
  }
  assert.ok(model.fakeButtons.length >= 4, 'menu spans and div buttons are seen as fake buttons');
});

test('PRISM contrast maths matches WCAG reference values', () => {
  const { U } = load();
  const c = (a, b) => Math.round(U.prism.contrast(U.prism.parseColor(a), U.prism.parseColor(b)) * 100) / 100;
  assert.equal(c('rgb(0,0,0)', 'rgb(255,255,255)'), 21);
  assert.equal(c('rgb(119,119,119)', 'rgb(255,255,255)'), 4.48); // #777 just fails AA
  assert.equal(c('rgb(118,118,118)', 'rgb(255,255,255)'), 4.54); // #767676 just passes
});

test('GUARD tags passwords, cards and ID numbers, not ordinary fields', () => {
  const { U, doc } = load();
  U.guard.tag(U.atlas.scan(doc));
  const s = (n) => doc.querySelector('[name="' + n + '"]').hasAttribute('data-unbound-sensitive');
  assert.ok(s('password'));
  assert.ok(s('card_number'));
  assert.ok(s('member_id'), 'insurance member ID is private');
  assert.ok(!s('city'));
  assert.ok(!s('fullname'));
  assert.ok(U.guard.isRiskyControl(doc.querySelector('button[type="submit"]')), 'pay button is risky');
});

// ---- one test per group --------------------------------------------------
test('Hand tremor: 44px targets on, accidental second tap dropped', () => {
  const { U, doc, apply } = load();
  apply(['tremor']);
  assert.ok(doc.documentElement.classList.contains('unbound-big-targets'));
  const btn = doc.querySelector('.btn');
  let stopped = 0;
  const ev = () => ({ isTrusted: true, target: btn, preventDefault() {}, stopImmediatePropagation() { stopped++; } });
  // Fire through the real capture listener by dispatching a trusted-looking event object.
  const listener = U.bridge._clickGuard;
  listener(ev()); listener(ev());
  assert.equal(stopped, 1, 'second tap within 600 ms is ignored');
});

test('Low vision: zoom, high contrast and one column', () => {
  const { doc, apply } = load();
  apply(['lowVision'], { textScale: 1.5 });
  const html = doc.documentElement;
  for (const c of ['unbound-scale', 'unbound-contrast', 'unbound-one-col', 'unbound-big-targets', 'unbound-keyboard']) assert.ok(html.classList.contains(c), c);
  assert.equal(html.style.getPropertyValue('--unbound-scale'), '1.5');
});

test('Blind / screen reader: real buttons, labels, alt text, language, live region', () => {
  const { doc, apply, win } = load();
  apply(['screenReader']);
  const menu = doc.querySelector('.menu span');
  assert.equal(menu.getAttribute('role'), 'button');
  assert.equal(menu.getAttribute('tabindex'), '0');
  const call = doc.querySelector('.btn');
  call.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepEqual(win.alerts, ['Calling the clinic'], 'Enter activates a repaired div button');
  assert.equal(doc.querySelector('[name="fullname"]').getAttribute('aria-label'), 'Full name');
  assert.equal(doc.querySelector('[name="email"]').getAttribute('aria-label'), 'Email');
  assert.equal(doc.querySelector('[name="city"]').getAttribute('aria-label'), 'City');
  assert.match(doc.querySelector('img').getAttribute('alt'), /riverside logo/i);
  assert.ok(doc.documentElement.getAttribute('lang'));
  assert.ok(doc.querySelector('[data-unbound-ui="live"][aria-live="polite"]'));
  assert.ok(doc.querySelector('[data-unbound-ui="skip"]'));
  assert.ok(doc.querySelector('[role="main"]'), 'a main landmark is marked');
});

test('Colour blind: words and icons added where colour alone spoke', () => {
  const { doc, apply } = load();
  apply(['colorBlind']);
  const notes = Array.from(doc.querySelectorAll('[data-unbound-ui="note"], [data-unbound-ui="status"]')).map((n) => n.textContent);
  assert.ok(notes.some((t) => /Error/.test(t)), 'error gets a word');
  assert.ok(notes.some((t) => /Done/.test(t)), 'success gets a word');
  const member = doc.querySelector('[name="member_id"]');
  assert.ok(member.getAttribute('aria-describedby'), 'error note is tied to the field');
  assert.match(doc.querySelector('label.req').textContent, /\(required\)/);
});

test('Dyslexia: reading spacing and read-aloud shortcut', () => {
  const { doc, apply, U } = load();
  apply(['dyslexia']);
  assert.ok(doc.documentElement.classList.contains('unbound-readable'));
  assert.ok(U.state.features.has('readAloud'));
});

test('ADHD: clutter hidden, long form shown one step at a time', () => {
  const { doc, apply, win } = load();
  apply(['adhd']);
  assert.ok(doc.querySelector('aside').hasAttribute('data-unbound-hidden'), 'sidebar ad hidden');
  assert.ok(doc.querySelector('.promo').hasAttribute('data-unbound-hidden'), 'sticky promo hidden');
  const nav = doc.querySelector('[data-unbound-ui="steps"]');
  assert.ok(nav, 'step navigation added');
  assert.match(nav.textContent, /Step 1 of \d/);
  const hiddenBefore = doc.querySelectorAll('#booking > [data-unbound-step-hidden]').length;
  assert.ok(hiddenBefore > 0);
  // Required field empty: Next must not move on.
  nav.querySelector('[data-step="next"]').click();
  assert.match(nav.textContent, /Step 1 of/);
  doc.querySelector('[name="fullname"]').value = 'Sam Lee';
  nav.querySelector('[data-step="next"]').click();
  assert.match(nav.textContent, /Step 2 of/);
  assert.ok(doc.querySelector('[name="fullname"]').closest('[data-unbound-step-hidden]'), 'step 1 now hidden');
  void win;
});

test('Voice only: numbers, named commands, GUARD confirmation, no dictation into private fields', async () => {
  const { doc, apply, U, win } = load();
  let submitted = 0;
  doc.getElementById('booking').addEventListener('submit', () => submitted++);
  apply(['voice']);
  assert.ok(doc.querySelector('[data-unbound-ui="cmdbar"]'), 'command bar is ready');
  let r = await U.bridge.run('show numbers');
  assert.ok(doc.querySelectorAll('.unbound-badge').length > 5);
  r = await U.bridge.run('click call us');
  assert.ok(r.ok);
  assert.deepEqual(win.alerts, ['Calling the clinic']);
  // Risky: pay button asks first. Say "no" and nothing is sent.
  const pending = U.bridge.run('click pay deposit');
  await sleep(10);
  assert.ok(doc.querySelector('[data-unbound-ui="guard"]'), 'confirmation shown');
  await U.bridge.run('no');
  r = await pending;
  assert.equal(r.ok, false);
  assert.equal(submitted, 0, 'form not submitted');
  // Dictation into a password field is refused.
  doc.querySelector('[name="password"]').focus();
  r = await U.bridge.run('type hunter2');
  assert.equal(r.ok, false);
  assert.equal(doc.querySelector('[name="password"]').value, '');
  doc.querySelector('[name="city"]').focus();
  r = await U.bridge.run('type Leeds');
  assert.equal(doc.querySelector('[name="city"]').value, 'Leeds');
});

test('Keyboard or switch: skip link, focus outline, every clickable reachable', () => {
  const { doc, apply } = load();
  apply(['keyboard']);
  assert.ok(doc.documentElement.classList.contains('unbound-keyboard'));
  const skip = doc.querySelector('[data-unbound-ui="skip"]');
  assert.ok(skip && skip === doc.body.firstElementChild);
  for (const el of doc.querySelectorAll('[onclick]')) assert.equal(el.getAttribute('tabindex'), '0');
});

test('Deaf / hard of hearing: caption notice and a visual flash when sound plays', () => {
  const { doc, apply, win } = load();
  apply(['deaf']);
  assert.match(doc.querySelector('[data-unbound-ui="notice"]').textContent, /no captions/);
  const audio = doc.createElement('audio');
  doc.body.appendChild(audio);
  audio.dispatchEvent(new win.Event('play'));
  assert.ok(doc.querySelector('[data-unbound-ui="flash"]'), 'screen edge flashes');
});

test('Memory and thinking: plain words, and remembered answers that never include secrets', async () => {
  const { doc, apply, ext, win } = load();
  apply(['cognitive']);
  const lead = doc.querySelector('.lead');
  assert.match(lead.textContent, /before your appointment/);
  assert.match(lead.textContent, /you must get a referral/);
  assert.ok(lead.querySelector('.unbound-plain[title="Original word: prior to"]'));
  const set = (n, v) => { const el = doc.querySelector('[name="' + n + '"]'); el.value = v; el.dispatchEvent(new win.Event('change', { bubbles: true })); };
  set('city', 'Leeds');
  set('password', 'hunter2');
  set('card_number', '4111111111111111');
  await sleep(20);
  const saved = JSON.stringify(win.chrome.storage.local.data);
  assert.match(saved, /Leeds/);
  assert.doesNotMatch(saved, /hunter2/);
  assert.doesNotMatch(saved, /4111/);
  void ext;
});

test('Memory and thinking: saved answers are offered, filled only on request', async () => {
  const first = load();
  first.apply(['cognitive']);
  const c = first.doc.querySelector('[name="city"]');
  c.value = 'Leeds';
  c.dispatchEvent(new first.win.Event('change', { bubbles: true }));
  await sleep(20);
  const stored = first.win.chrome.storage.local.data;
  const second = load();
  second.win.chrome.storage.local.data['unbound.answers'] = stored['unbound.answers'];
  Object.assign(second.win.chrome.storage.local.data, stored);
  second.apply(['cognitive']);
  await sleep(30);
  const offer = second.doc.querySelector('[data-unbound-ui="answers"] button');
  assert.ok(offer, 'offer to fill is shown');
  assert.equal(second.doc.querySelector('[name="city"]').value, '', 'nothing filled before asking');
  offer.click();
  assert.equal(second.doc.querySelector('[name="city"]').value, 'Leeds');
});

test('Autism, seizures, motion: animation stopped and autoplay paused', () => {
  const { doc, apply } = load();
  apply(['calm']);
  assert.ok(doc.documentElement.classList.contains('unbound-calm-motion'));
  assert.ok(doc.documentElement.classList.contains('unbound-calm-colors'));
  const v = doc.querySelector('video');
  assert.equal(v.autoplay, false);
  assert.equal(v._paused, true);
});

test('Easy preset for older adults turns on the essentials together', () => {
  const { doc, apply, U } = load();
  apply(['easy']);
  for (const f of ['bigTargets', 'textScale', 'tremorGuard', 'keyboardBoost', 'plainLanguage', 'calmMotion', 'readAloud', 'rememberAnswers']) assert.ok(U.state.features.has(f), f);
  assert.ok(doc.documentElement.classList.contains('unbound-scale'));
});

// ---- whole-engine behaviour ---------------------------------------------
// Serialize a DOM tree with attributes sorted, so restoring an attribute
// (which browsers append at the end) still compares equal. GUARD's
// data-unbound-sensitive tag is skipped: GUARD stays on while UNBOUND runs.
function canon(node) {
  if (node.nodeType === 3) return node.textContent;
  if (node.nodeType !== 1) return '';
  const attrs = node.getAttributeNames().filter((n) => n !== 'data-unbound-sensitive').sort().map((n) => n + '="' + node.getAttribute(n) + '"').join(' ');
  return '<' + node.tagName + (attrs ? ' ' + attrs : '') + '>' + Array.from(node.childNodes).map(canon).join('') + '</' + node.tagName + '>';
}

test('Switching everything off restores the page exactly', () => {
  const { doc, apply, U } = load();
  const before = canon(doc.body);
  const htmlAttrs = doc.documentElement.getAttributeNames().join(',');
  apply(U.PROFILES.map((p) => p.id));
  assert.notEqual(canon(doc.body), before);
  apply([]);
  // The command bar and live region are UNBOUND's own and removed too.
  assert.equal(canon(doc.body), before);
  assert.equal(doc.documentElement.className, '');
  assert.equal(doc.documentElement.getAttributeNames().filter((n) => n !== 'class' && n !== 'style').join(','), htmlAttrs);
});

test('SYNC adapts content that appears after the page loads', async () => {
  const { doc, apply } = load();
  apply(['screenReader']);
  await sleep(1500 + 450); // the page adds a "Stay signed in" div button at 1.5 s
  const late = Array.from(doc.querySelectorAll('.btn')).find((b) => /Stay signed in/.test(b.textContent));
  assert.ok(late, 'late content arrived');
  assert.equal(late.getAttribute('role'), 'button');
  assert.equal(late.getAttribute('tabindex'), '0');
});

test('report is sent for the toolbar badge', () => {
  const { apply, ext } = load();
  apply(['tremor']);
  const last = ext.sent.filter((m) => m.type === 'unbound:report').pop();
  assert.ok(last && last.total > 0 && last.active === true);
});

test('a settings change made while the page is starting is not undone by startup', async () => {
  const { U } = load();
  const start = U.engine.start();          // reads saved (empty) settings...
  await U.api.set('settings', Object.assign({}, U.DEFAULT_SETTINGS, { profiles: ['adhd'] })); // ...while the person picks a profile
  await start;
  assert.ok(U.state.features.has('focusMode'), 'the newer choice wins');
});

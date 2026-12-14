/*
 * UNBOUND · content/main.js  — the engine loop.
 *
 *   settings ──► resolveFeatures ──► ATLAS scan ──► PRISM barriers
 *                                           │
 *                         GUARD tags ◄──────┤
 *                                           ▼
 *                           MORPH / BRIDGE / ECHO apply fixes
 *                                           │
 *                     SYNC watches the page ┘ (re-runs on change)
 *
 * Every part is a plain object on the shared UNBOUND namespace, loaded in
 * the order listed in manifest.json. Content scripts of one extension share
 * one isolated world, so no bundler or module loader is needed, and the
 * site's own JavaScript cannot see or tamper with UNBOUND's variables.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});
  if (UNBOUND.started) return; // injected twice (e.g. bfcache): do nothing
  UNBOUND.started = true;

  const doc = root.document;
  const host = doc.location ? doc.location.hostname : '';

  UNBOUND.state = { settings: null, features: new Set(), report: null, fixes: {} };

  async function loadSettings() {
    const saved = await UNBOUND.api.get('settings', null);
    return Object.assign({}, UNBOUND.DEFAULT_SETTINGS, saved || {});
  }

  function run(reason) {
    const st = UNBOUND.state;
    const model = UNBOUND.atlas.scan(doc);
    const analysis = UNBOUND.prism.analyse(model, doc);
    const sensitive = UNBOUND.guard.tag(model);
    const f = st.features;

    let fixes = {};
    if (f.size > 1 || !f.has('guard')) {
      fixes = UNBOUND.morph.apply(f, model, analysis, st.settings, doc);
    }
    UNBOUND.bridge.tremorGuard(f.has('tremorGuard'), doc);
    UNBOUND.bridge.numberedTargets(f.has('numberedTargets'), doc);
    UNBOUND.echo.readAloud(f.has('readAloud'), doc);
    if (reason !== 'sync') {
      UNBOUND.echo.voiceControl(f.has('voiceControl'), doc);
      UNBOUND.sync.rememberAnswers(f.has('rememberAnswers'), doc);
    }

    st.fixes = fixes;
    st.report = {
      url: model.url,
      title: model.title,
      barriers: analysis.counts,
      totalBarriers: analysis.total,
      fixes,
      totalFixes: Object.values(fixes).reduce((a, b) => a + b, 0),
      sensitiveFields: sensitive,
      features: Array.from(f),
      scanned: { controls: model.interactive.length, headings: model.headings.length, images: model.images.length, fields: model.fields.length, media: model.media.length }
    };
    UNBOUND.api.sendMessage({ type: 'unbound:report', total: analysis.total, active: f.size > 1 });
    return st.report;
  }

  let changesSeen = 0;
  async function start() {
    const before = changesSeen;
    const settings = await loadSettings();
    // If settings changed while we were reading them, the newer change has
    // already been applied; applying the older copy now would undo it.
    if (changesSeen === before) applySettings(settings, 'start');
  }

  function applySettings(settings, reason) {
    const st = UNBOUND.state;
    st.settings = settings;
    const next = UNBOUND.resolveFeatures(settings, host);
    // Start clean whenever the set of features changes, so turning a feature
    // off really removes it.
    UNBOUND.sync.stop();
    UNBOUND.morph.reset(doc);
    UNBOUND.bridge.tremorGuard(false, doc);
    UNBOUND.bridge.numberedTargets(false, doc);
    UNBOUND.echo.readAloud(false, doc);
    st.features = next;
    run(reason);
    if (next.size > 1) {
      UNBOUND.sync.start(() => run('sync'), doc);
      if (reason === 'change' && next.has('announcer')) {
        UNBOUND.morph.announce('UNBOUND updated this page: ' + st.report.totalFixes + ' changes.', doc);
      }
    }
  }

  // Settings changed in the popup, the options page or on another device.
  UNBOUND.api.onChanged((changes) => {
    if (changes.settings) {
      changesSeen++;
      applySettings(Object.assign({}, UNBOUND.DEFAULT_SETTINGS, changes.settings.newValue || {}), 'change');
    }
  });

  UNBOUND.api.onMessage((msg, sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'unbound:get-report') {
      sendResponse(UNBOUND.state.report || run('report'));
    } else if (msg.type === 'unbound:open-command-bar') {
      UNBOUND.echo.openBar(doc, true);
      sendResponse({ ok: true });
    } else if (msg.type === 'unbound:read-page') {
      sendResponse(UNBOUND.echo.readPage(doc));
    } else if (msg.type === 'unbound:rescan') {
      sendResponse(run('report'));
    }
  });

  UNBOUND.engine = { run, applySettings, start };
  if (UNBOUND.autostart !== false) start();
})(typeof globalThis !== 'undefined' ? globalThis : this);

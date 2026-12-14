/*
 * UNBOUND · shared/profiles.js
 *
 * The single source of truth for WHAT UNBOUND changes for WHOM.
 *
 * Design decision: profiles are bundles of small, independent FEATURES.
 * A person picks one or more profiles (for example "Hand tremor" + "Low
 * vision"), UNBOUND takes the union of their features, and the options page
 * lets them switch any single feature on or off on top of that. This keeps
 * each fix testable on its own and means a new profile is just a new list.
 *
 * Shared by the popup, the options page, the background worker and the
 * content scripts, so it must stay free of DOM or extension calls.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  // Every adjustable feature, the engine part that does it, and plain words
  // for the options page.
  const FEATURES = {
    bigTargets:      { part: 'MORPH',  label: 'Bigger buttons and links (at least 44px)' },
    tremorGuard:     { part: 'BRIDGE', label: 'Ignore accidental double taps' },
    textScale:       { part: 'MORPH',  label: 'Larger text and page zoom', value: 1.25 },
    highContrast:    { part: 'MORPH',  label: 'High contrast colours' },
    singleColumn:    { part: 'MORPH',  label: 'One simple column' },
    semanticRepair:  { part: 'MORPH',  label: 'Fix missing labels, roles, headings and alt text' },
    announcer:       { part: 'MORPH',  label: 'Announce page changes to screen readers' },
    colorSafe:       { part: 'MORPH',  label: 'Add words and icons where colour alone carries meaning' },
    readable:        { part: 'MORPH',  label: 'Reading spacing and a soft background' },
    readAloud:       { part: 'ECHO',   label: 'Read text aloud' },
    focusMode:       { part: 'MORPH',  label: 'Focus mode: hide clutter, show the main content' },
    formSteps:       { part: 'MORPH',  label: 'Show long forms one step at a time' },
    voiceControl:    { part: 'ECHO',   label: 'Voice commands' },
    numberedTargets: { part: 'BRIDGE', label: 'Number every control (say "click 4")' },
    keyboardBoost:   { part: 'BRIDGE', label: 'Thick focus outline, skip link, everything reachable by keyboard' },
    captions:        { part: 'MORPH',  label: 'Turn on captions and flag videos without them' },
    visualAlerts:    { part: 'MORPH',  label: 'Flash the screen edge when a sound plays' },
    plainLanguage:   { part: 'MORPH',  label: 'Plain words for hard words' },
    rememberAnswers: { part: 'SYNC',   label: 'Remember my answers on forms (never passwords or card numbers)' },
    calmMotion:      { part: 'MORPH',  label: 'Stop animations, autoplay and flashing' },
    calmColors:      { part: 'MORPH',  label: 'Calmer, softer colours' },
    guard:           { part: 'GUARD',  label: 'Protect passwords, card numbers and risky buttons', locked: true }
  };

  // The 12 groups from "Who UNBOUND helps". Order is the order in the popup.
  const PROFILES = [
    { id: 'tremor',       name: 'Hand tremor',              hint: 'Big targets, no accidental double taps',
      features: ['bigTargets', 'tremorGuard', 'keyboardBoost'] },
    { id: 'lowVision',    name: 'Low vision',               hint: 'Large, high-contrast, one column',
      features: ['textScale', 'highContrast', 'singleColumn', 'bigTargets', 'keyboardBoost'] },
    { id: 'screenReader', name: 'Blind / screen reader',    hint: 'Real buttons, labels, headings, announcements',
      features: ['semanticRepair', 'announcer', 'keyboardBoost'] },
    { id: 'colorBlind',   name: 'Colour blind',             hint: 'Words and icons, not just colour',
      features: ['colorSafe'] },
    { id: 'dyslexia',     name: 'Dyslexia',                 hint: 'Spacing, soft background, read aloud',
      features: ['readable', 'readAloud'] },
    { id: 'adhd',         name: 'ADHD / attention',         hint: 'Focus mode, one step at a time',
      features: ['focusMode', 'formSteps', 'calmMotion'] },
    { id: 'voice',        name: 'Voice only',               hint: 'Every control named and numbered',
      features: ['voiceControl', 'numberedTargets', 'semanticRepair'] },
    { id: 'keyboard',     name: 'Keyboard or switch',       hint: 'Everything reachable, thick focus outline',
      features: ['keyboardBoost', 'semanticRepair', 'bigTargets'] },
    { id: 'deaf',         name: 'Deaf / hard of hearing',   hint: 'Captions and visual alerts',
      features: ['captions', 'visualAlerts'] },
    { id: 'cognitive',    name: 'Memory and thinking',      hint: 'Plain words, steps, remembered answers',
      features: ['plainLanguage', 'formSteps', 'rememberAnswers', 'focusMode'] },
    { id: 'calm',         name: 'Autism, seizures, motion', hint: 'No motion or flashing, calm colours',
      features: ['calmMotion', 'calmColors'] },
    { id: 'easy',         name: 'Easy (older adults)',      hint: 'One preset with the essentials',
      features: ['bigTargets', 'textScale', 'tremorGuard', 'keyboardBoost', 'plainLanguage', 'calmMotion', 'readAloud', 'rememberAnswers'] }
  ];

  const DEFAULT_SETTINGS = {
    enabled: true,
    profiles: [],          // ids from PROFILES
    overrides: {},         // featureId -> true/false, set on the options page
    textScale: 1.25,       // 1.0 to 2.0
    disabledSites: []      // hostnames where the person switched UNBOUND off
  };

  /**
   * Work out which features are on for these settings and this host.
   * Pure function: easy to unit test, used by every part of the extension.
   */
  function resolveFeatures(settings, hostname) {
    const s = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const on = new Set();
    if (!s.enabled || (hostname && s.disabledSites.includes(hostname))) return on;
    for (const id of s.profiles) {
      const p = PROFILES.find((x) => x.id === id);
      if (p) p.features.forEach((f) => on.add(f));
    }
    for (const [f, v] of Object.entries(s.overrides || {})) {
      if (!(f in FEATURES)) continue;
      if (v) on.add(f); else on.delete(f);
    }
    // GUARD is never optional while UNBOUND is running on a page.
    on.add('guard');
    return on;
  }

  UNBOUND.FEATURES = FEATURES;
  UNBOUND.PROFILES = PROFILES;
  UNBOUND.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  UNBOUND.resolveFeatures = resolveFeatures;
})(typeof globalThis !== 'undefined' ? globalThis : this);

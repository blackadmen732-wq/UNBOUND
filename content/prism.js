/*
 * UNBOUND · content/prism.js  — PRISM, the barrier finder.
 *
 * PRISM takes ATLAS's model and lists the barriers on this page, each tied to
 * a WCAG 2.2 success criterion. The popup shows the count, and MORPH uses the
 * same list so a fix is only applied where there is a real problem.
 *
 * The checks mirror the most common failures in the WebAIM Million survey:
 * low-contrast text, images without alt text, empty links and buttons,
 * unlabeled form fields and a missing page language.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  const CHECKS = {
    'missing-lang':    { wcag: '3.1.1', text: 'Page language is not set' },
    'img-no-alt':      { wcag: '1.1.1', text: 'Image has no text alternative' },
    'empty-control':   { wcag: '4.1.2', text: 'Button or link has no name' },
    'field-no-label':  { wcag: '1.3.1', text: 'Form field has no label' },
    'fake-button':     { wcag: '2.1.1', text: 'Clickable item cannot be reached by keyboard' },
    'small-target':    { wcag: '2.5.8', text: 'Tap target is smaller than 24px' },
    'low-contrast':    { wcag: '1.4.3', text: 'Text contrast is below 4.5:1' },
    'no-headings':     { wcag: '1.3.1', text: 'Page has no headings to navigate by' },
    'no-captions':     { wcag: '1.2.2', text: 'Video has no captions' },
    'autoplay':        { wcag: '1.4.2', text: 'Media starts playing by itself' },
    'color-only':      { wcag: '1.4.1', text: 'Meaning shown by colour alone' }
  };

  // --- colour maths (WCAG relative luminance) --------------------------
  function parseColor(str) {
    const m = /rgba?\(([^)]+)\)/.exec(str || '');
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function luminance(c) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrast(a, b) {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  // Walk up until we find a non-transparent background.
  function backgroundOf(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = parseColor(root.getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.5) return c;
      if (root.getComputedStyle(n).backgroundImage !== 'none') return null; // can't judge over images
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }

  const COLOR_WORDS = /\b(error|invalid|danger|success|valid|warning|required|ok|fail(ed)?|alert)\b/i;

  function analyse(model, doc) {
    doc = doc || root.document;
    const barriers = [];
    const add = (type, el, extra) => barriers.push(Object.assign({ type, el, wcag: CHECKS[type].wcag, text: CHECKS[type].text }, extra || {}));

    if (!model.lang) add('missing-lang', doc.documentElement);
    if (model.headings.length === 0) add('no-headings', doc.body);

    model.images.forEach((i) => { if (i.alt === null) add('img-no-alt', i.el); });

    model.interactive.forEach((c) => {
      const isField = /^(input|select|textarea)$/.test(c.tag) && !/^(submit|button|reset|image)$/.test(c.el.type);
      if (!isField && !c.name) add('empty-control', c.el);
      const r = c.el.getBoundingClientRect();
      // jsdom and hidden layouts report 0x0; only judge real layouts.
      if (r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24) && !(c.tag === 'a' && isInlineLink(c.el))) {
        add('small-target', c.el, { size: Math.round(r.width) + 'x' + Math.round(r.height) });
      }
    });

    model.fields.forEach((f) => {
      const el = f.el;
      const hasLabel = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ||
        (el.id && doc.querySelector('label[for="' + UNBOUND.dom.cssEscape(el.id) + '"]')) || el.closest('label');
      if (!hasLabel && !/^(radio|checkbox)$/.test(f.type) ) add('field-no-label', el);
    });

    model.fakeButtons.forEach((b) => add('fake-button', b.el));

    model.media.forEach((m) => {
      if (m.kind === 'video' && m.tracks === 0) add('no-captions', m.el);
      if (m.autoplay) add('autoplay', m.el);
    });

    // Contrast: sample up to 400 text-bearing elements to stay fast.
    let sampled = 0;
    const walker = doc.createTreeWalker(doc.body || doc.documentElement, 1 /* SHOW_ELEMENT */);
    for (let n = walker.nextNode(); n && sampled < 400; n = walker.nextNode()) {
      if (UNBOUND.dom.isOwn(n)) continue;
      const direct = Array.from(n.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim());
      if (!direct) continue;
      sampled++;
      const cs = root.getComputedStyle(n);
      const fg = parseColor(cs.color);
      const bg = backgroundOf(n);
      if (!fg || !bg) continue;
      const ratio = contrast(fg, bg);
      const size = parseFloat(cs.fontSize) || 16;
      const bold = parseInt(cs.fontWeight, 10) >= 700;
      const large = size >= 24 || (bold && size >= 18.66);
      if (ratio < (large ? 3 : 4.5)) add('low-contrast', n, { ratio: Math.round(ratio * 100) / 100 });
    }

    // Colour-only meaning: a status class with no words that say the status.
    doc.querySelectorAll('[class*="error"], [class*="invalid"], [class*="success"], [class*="warning"], [class*="danger"], [class$="-ok"], [class*="-ok "], [class~="ok"], [aria-invalid="true"]').forEach((el) => {
      if (UNBOUND.dom.isOwn(el)) return;
      const t = UNBOUND.dom.text(el);
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || !COLOR_WORDS.test(t)) add('color-only', el);
    });

    const counts = {};
    barriers.forEach((b) => { counts[b.type] = (counts[b.type] || 0) + 1; });
    return { barriers, counts, total: barriers.length };
  }

  function isInlineLink(a) {
    // Links inside a sentence are exempt from target size (WCAG 2.5.8 "inline").
    const p = a.parentElement;
    return !!(p && /^(P|LI|SPAN|TD)$/.test(p.tagName) && UNBOUND.dom.text(p).length > UNBOUND.dom.text(a).length + 20);
  }

  UNBOUND.prism = { analyse, CHECKS, contrast, parseColor };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/*
 * UNBOUND · content/atlas.js  — ATLAS, the page scan.
 *
 * ATLAS reads the page once and builds a plain model of it: every control a
 * person can act on, every heading, image, form field and media element.
 * Every other engine part works from this model instead of re-querying the
 * DOM, which keeps the rest of the code simple and fast.
 *
 * Key decision: "is this clickable?" cannot rely on tags alone. Many sites
 * build buttons from <div>s with a click handler, which keyboards, switches,
 * voice control and screen readers cannot reach. ATLAS therefore also flags
 * elements that LOOK clickable (cursor: pointer, onclick, tabindex) so MORPH
 * can turn them into real controls.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  const NATIVE_INTERACTIVE =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, ' +
    '[role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], ' +
    '[role="menuitem"], [role="switch"], [role="option"], [contenteditable="true"]';

  // Anything UNBOUND itself adds carries this attribute so scans skip it.
  const OWN = '[data-unbound-ui]';

  function isOwn(el) {
    return !!(el.closest && el.closest(OWN));
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.hidden || el.closest('[hidden], [aria-hidden="true"]')) return false;
    const cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return true;
  }

  function text(el) {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /*
   * A simplified accessible-name calculation (after the W3C "accname" spec):
   * aria-labelledby > aria-label > <label> > alt/title > visible text >
   * placeholder. Good enough to tell whether a control has a usable name and
   * to let voice commands match "click Book appointment".
   */
  function accName(el) {
    const doc = el.ownerDocument;
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = by.split(/\s+/).map((id) => doc.getElementById(id)).filter(Boolean).map(text).join(' ').trim();
      if (t) return t;
    }
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    if (el.id) {
      const lab = doc.querySelector('label[for="' + cssEscape(el.id) + '"]');
      if (lab && text(lab)) return text(lab);
    }
    const wrap = el.closest('label');
    if (wrap && text(wrap)) return text(wrap);
    if (el.tagName === 'IMG' || (el.tagName === 'INPUT' && el.type === 'image')) {
      const alt = (el.getAttribute('alt') || '').trim();
      if (alt) return alt;
    }
    if (el.tagName === 'INPUT' && /^(submit|button|reset)$/.test(el.type) && el.value) return el.value;
    const own = text(el);
    if (own && !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return own;
    const img = el.querySelector && el.querySelector('img[alt]:not([alt=""])');
    if (img) return img.getAttribute('alt').trim();
    const title = (el.getAttribute('title') || '').trim();
    if (title) return title;
    const ph = (el.getAttribute('placeholder') || '').trim();
    if (ph) return ph;
    return '';
  }

  function cssEscape(s) {
    return root.CSS && root.CSS.escape ? root.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');
  }

  // Looks clickable but is not a real control: the classic "div button".
  function isFakeButton(el) {
    if (el.matches(NATIVE_INTERACTIVE)) return false;
    if (el.hasAttribute('onclick')) return true;
    if (el.hasAttribute('data-unbound-clickable')) return true;
    const cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
    if (cs && cs.cursor === 'pointer') {
      // Only count the outermost pointer element, not every child inside it.
      const parent = el.parentElement;
      const pcs = parent && root.getComputedStyle(parent);
      return !(pcs && pcs.cursor === 'pointer');
    }
    return false;
  }

  function scan(doc) {
    doc = doc || root.document;
    const body = doc.body;
    const model = {
      url: doc.location ? doc.location.href : '',
      lang: doc.documentElement.getAttribute('lang') || '',
      title: doc.title || '',
      interactive: [],
      fakeButtons: [],
      headings: [],
      images: [],
      fields: [],
      forms: [],
      media: [],
      landmarks: [],
      scannedAt: Date.now()
    };
    if (!body) return model;

    doc.querySelectorAll(NATIVE_INTERACTIVE).forEach((el) => {
      if (isOwn(el) || !isVisible(el)) return;
      model.interactive.push({ el, name: accName(el), tag: el.tagName.toLowerCase() });
    });

    body.querySelectorAll('div, span, li, td, img, svg, p').forEach((el) => {
      if (isOwn(el) || !isVisible(el)) return;
      if (isFakeButton(el)) model.fakeButtons.push({ el, name: accName(el) });
    });

    doc.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]').forEach((el) => {
      if (isOwn(el) || !isVisible(el)) return;
      const level = el.getAttribute('aria-level') || el.tagName.replace(/\D/g, '') || '2';
      model.headings.push({ el, level: Number(level), name: text(el) });
    });

    doc.querySelectorAll('img').forEach((el) => {
      if (isOwn(el)) return;
      model.images.push({ el, alt: el.getAttribute('alt'), src: el.getAttribute('src') || '' });
    });

    doc.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea').forEach((el) => {
      if (isOwn(el)) return;
      model.fields.push({ el, name: accName(el), type: (el.type || el.tagName).toLowerCase() });
    });

    doc.querySelectorAll('form').forEach((el) => { if (!isOwn(el)) model.forms.push({ el }); });
    doc.querySelectorAll('video, audio').forEach((el) => {
      model.media.push({ el, kind: el.tagName.toLowerCase(), tracks: el.querySelectorAll('track').length, autoplay: el.autoplay });
    });
    doc.querySelectorAll('main, [role="main"], nav, [role="navigation"], header, footer, aside, [role="complementary"]').forEach((el) => {
      if (!isOwn(el)) model.landmarks.push({ el, role: el.getAttribute('role') || el.tagName.toLowerCase() });
    });
    return model;
  }

  UNBOUND.dom = { accName, isVisible, isOwn, text, cssEscape, NATIVE_INTERACTIVE };
  UNBOUND.atlas = { scan };
})(typeof globalThis !== 'undefined' ? globalThis : this);

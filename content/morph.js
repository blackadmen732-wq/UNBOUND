/*
 * UNBOUND · content/morph.js  — MORPH, the page rebuilder.
 *
 * MORPH turns the features that are switched on into changes on the page.
 * Two kinds of change:
 *
 *  - Page-wide visual changes are classes on <html> backed by unbound.css.
 *  - Structural repairs (labels, roles, alt text, form steps, notices...) are
 *    done in the DOM. Every DOM change is recorded in an UNDO LOG, so turning
 *    a feature off restores the site exactly as it was. Elements we already
 *    fixed are marked with [data-unbound-fixed] so SYNC can re-run MORPH on
 *    new content without fixing anything twice.
 *
 * MORPH never removes site content and never changes what a form submits;
 * it only adds meaning, changes presentation, or hides clutter reversibly.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});
  const D = () => UNBOUND.dom;

  const CLASS_FOR = {
    bigTargets: 'unbound-big-targets',
    highContrast: 'unbound-contrast',
    singleColumn: 'unbound-one-col',
    readable: 'unbound-readable',
    focusMode: 'unbound-focus',
    keyboardBoost: 'unbound-keyboard',
    colorSafe: 'unbound-color-safe',
    calmMotion: 'unbound-calm-motion',
    calmColors: 'unbound-calm-colors',
    textScale: 'unbound-scale'
  };

  const undo = [];               // functions that reverse DOM changes
  let stats = {};                // feature -> number of fixes, for the popup

  function count(feature, n) { stats[feature] = (stats[feature] || 0) + (n === undefined ? 1 : n); }

  function markFixed(el, what) {
    const prev = el.getAttribute('data-unbound-fixed');
    const list = new Set((prev || '').split(/\s+/).filter(Boolean));
    if (list.has(what)) return false;
    list.add(what);
    el.setAttribute('data-unbound-fixed', Array.from(list).join(' '));
    undo.push(() => {
      const cur = new Set((el.getAttribute('data-unbound-fixed') || '').split(/\s+/).filter(Boolean));
      cur.delete(what);
      if (cur.size) el.setAttribute('data-unbound-fixed', Array.from(cur).join(' '));
      else el.removeAttribute('data-unbound-fixed');
    });
    return true;
  }
  function isFixed(el, what) {
    return (el.getAttribute('data-unbound-fixed') || '').split(/\s+/).includes(what);
  }

  // Set an attribute and remember the old value for undo.
  function setAttr(el, name, value) {
    const had = el.hasAttribute(name);
    const old = el.getAttribute(name);
    el.setAttribute(name, value);
    undo.push(() => { if (had) el.setAttribute(name, old); else el.removeAttribute(name); });
  }
  function addNode(node) { undo.push(() => node.remove()); return node; }

  function humanize(s) {
    return String(s || '')
      .replace(/\.[a-z0-9]{2,4}$/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/\d{3,}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ---------------------------------------------------------------------
  // semanticRepair: give the page the structure assistive tech needs.
  // ---------------------------------------------------------------------
  function makeRealButton(el) {
    if (!markFixed(el, 'button')) return;
    if (!el.hasAttribute('role')) setAttr(el, 'role', 'button');
    if (!el.hasAttribute('tabindex')) setAttr(el, 'tabindex', '0');
    if (!D().accName(el)) {
      const guess = humanize(el.className && typeof el.className === 'string' ? el.className.split(/\s+/)[0] : '') || 'Button';
      setAttr(el, 'aria-label', guess);
    }
    // Enter and Space activate it, exactly like a native <button>.
    const onKey = (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
    };
    el.addEventListener('keydown', onKey);
    undo.push(() => el.removeEventListener('keydown', onKey));
    count('semanticRepair');
  }

  function labelField(el, doc) {
    if (isFixed(el, 'label') || D().isOwn(el)) return;
    const hasLabel = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ||
      (el.id && doc.querySelector('label[for="' + D().cssEscape(el.id) + '"]')) || el.closest('label');
    if (hasLabel) return;
    // Best guess, in order: placeholder, text just before the field, title, name.
    let guess = (el.getAttribute('placeholder') || '').trim();
    if (!guess) {
      const prev = el.previousElementSibling;
      if (prev && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(prev.tagName)) guess = D().text(prev);
    }
    if (!guess) {
      const prevText = el.previousSibling && el.previousSibling.nodeType === 3 ? el.previousSibling.textContent.trim() : '';
      guess = prevText;
    }
    if (!guess) guess = (el.getAttribute('title') || '').trim() || humanize(el.name || el.id);
    if (!guess) return;
    markFixed(el, 'label');
    setAttr(el, 'aria-label', guess.replace(/[:*]\s*$/, '').slice(0, 80));
    count('semanticRepair');
  }

  function fixImage(img) {
    if (img.hasAttribute('alt') || isFixed(img, 'alt')) return;
    markFixed(img, 'alt');
    const inControl = img.closest('a[href], button, [role="button"]');
    const controlHasText = inControl && D().text(inControl);
    if (inControl && !controlHasText) {
      // The image is the only content of a link/button: it must be named.
      const file = (img.getAttribute('src') || '').split('/').pop().split('?')[0];
      setAttr(img, 'alt', humanize(file) || 'Link');
    } else {
      const file = (img.getAttribute('src') || '').split('/').pop().split('?')[0];
      const guess = humanize(file);
      // Name it from the file name and say that it is a guess, so nobody
      // mistakes it for a real description.
      setAttr(img, 'alt', guess ? 'Image: ' + guess : '');
    }
    count('semanticRepair');
  }

  function semanticRepair(model, doc) {
    if (!model.lang && !isFixed(doc.documentElement, 'lang')) {
      markFixed(doc.documentElement, 'lang');
      setAttr(doc.documentElement, 'lang', (root.navigator && root.navigator.language) || 'en');
      count('semanticRepair');
    }
    model.fakeButtons.forEach((b) => makeRealButton(b.el));
    model.fields.forEach((f) => labelField(f.el, doc));
    model.images.forEach((i) => fixImage(i.el));
    model.interactive.forEach((c) => {
      if (!c.name && !isFixed(c.el, 'name') && /^(a|button)$/.test(c.tag)) {
        const svgTitle = c.el.querySelector('svg title');
        const guess = (svgTitle && D().text(svgTitle)) || humanize(c.el.getAttribute('href') && c.el.getAttribute('href').split('/').filter(Boolean).pop()) || humanize(c.el.className);
        if (guess) { markFixed(c.el, 'name'); setAttr(c.el, 'aria-label', guess); count('semanticRepair'); }
      }
    });
    // A page with no <main> landmark: mark the most likely content block.
    if (!model.landmarks.some((l) => l.role === 'main')) {
      const main = findMainContent(doc);
      if (main && main !== doc.body && !isFixed(main, 'main')) {
        markFixed(main, 'main');
        setAttr(main, 'role', 'main');
        count('semanticRepair');
      }
    }
  }

  function findMainContent(doc) {
    const direct = doc.querySelector('main, [role="main"], article');
    if (direct) return direct;
    // Pick the block with the most paragraph text: a simple, robust heuristic.
    let best = null, bestScore = 0;
    doc.querySelectorAll('body div, body section').forEach((el) => {
      if (D().isOwn(el)) return;
      let score = 0;
      el.querySelectorAll(':scope > p, :scope > h1, :scope > h2, :scope > form, :scope > ul').forEach((p) => { score += D().text(p).length + (p.tagName === 'FORM' ? 400 : 0); });
      if (score > bestScore) { bestScore = score; best = el; }
    });
    return best || doc.body;
  }

  // ---------------------------------------------------------------------
  // keyboardBoost: skip link + every clickable thing focusable.
  // ---------------------------------------------------------------------
  function keyboardBoost(model, doc) {
    model.fakeButtons.forEach((b) => makeRealButton(b.el));
    if (!doc.querySelector('[data-unbound-ui="skip"]')) {
      const main = findMainContent(doc);
      if (main) {
        if (!main.id) setAttr(main, 'id', 'unbound-main');
        if (!main.hasAttribute('tabindex')) setAttr(main, 'tabindex', '-1');
        const a = doc.createElement('a');
        a.setAttribute('data-unbound-ui', 'skip');
        a.className = 'unbound-skip';
        a.href = '#' + main.id;
        a.textContent = 'Skip to main content';
        a.addEventListener('click', (e) => { e.preventDefault(); main.focus(); main.scrollIntoView && main.scrollIntoView(); });
        doc.body.insertBefore(addNode(a), doc.body.firstChild);
        count('keyboardBoost');
      }
    }
  }

  // ---------------------------------------------------------------------
  // announcer: a polite live region that speaks changes to screen readers.
  // ---------------------------------------------------------------------
  function ensureLive(doc) {
    let live = doc.querySelector('[data-unbound-ui="live"]');
    if (!live) {
      live = doc.createElement('div');
      live.setAttribute('data-unbound-ui', 'live');
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('role', 'status');
      live.className = 'unbound-live';
      doc.body.appendChild(addNode(live));
    }
    return live;
  }
  function announce(message, doc) {
    doc = doc || root.document;
    const live = ensureLive(doc);
    live.textContent = '';
    // A short delay makes screen readers treat it as new speech.
    root.setTimeout(() => { live.textContent = message; }, 50);
  }

  // ---------------------------------------------------------------------
  // colorSafe: words and icons where colour alone carries meaning.
  // ---------------------------------------------------------------------
  function statusWord(el) {
    const s = ((typeof el.className === 'string' ? el.className : '') + ' ' + (el.getAttribute('aria-invalid') === 'true' ? 'error' : '')).toLowerCase();
    if (/error|invalid|danger|fail/.test(s)) return ['⚠', 'Error'];
    if (/warn/.test(s)) return ['!', 'Warning'];
    if (/success|valid|(^|[\s-])ok($|[\s-])/.test(s)) return ['✓', 'Done'];
    return null;
  }
  function colorSafe(analysis, doc) {
    analysis.barriers.filter((b) => b.type === 'color-only').forEach((b) => {
      const el = b.el;
      if (isFixed(el, 'status')) return;
      const w = statusWord(el);
      if (!w) return;
      markFixed(el, 'status');
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
        const note = doc.createElement('span');
        note.setAttribute('data-unbound-ui', 'note');
        note.className = 'unbound-field-note';
        note.id = 'unbound-note-' + Math.random().toString(36).slice(2, 8);
        note.textContent = w[0] + ' ' + w[1] + ': please check this field';
        el.insertAdjacentElement('afterend', addNode(note));
        const prev = el.getAttribute('aria-describedby');
        setAttr(el, 'aria-describedby', ((prev || '') + ' ' + note.id).trim());
      } else {
        const tag = doc.createElement('span');
        tag.setAttribute('data-unbound-ui', 'status');
        tag.className = 'unbound-status';
        tag.textContent = w[0] + ' ' + w[1] + ':';
        el.insertBefore(addNode(tag), el.firstChild);
      }
      count('colorSafe');
    });
    // "Required" shown only by a red asterisk.
    doc.querySelectorAll('label').forEach((lab) => {
      if (isFixed(lab, 'required') || D().isOwn(lab)) return;
      const t = D().text(lab);
      if (/\*\s*$/.test(t) && !/required/i.test(t)) {
        markFixed(lab, 'required');
        const s = doc.createElement('span');
        s.setAttribute('data-unbound-ui', 'required');
        s.textContent = ' (required)';
        lab.appendChild(addNode(s));
        count('colorSafe');
      }
    });
  }

  // ---------------------------------------------------------------------
  // singleColumn: stack wide multi-column layouts.
  // ---------------------------------------------------------------------
  function singleColumn(doc) {
    const vw = root.innerWidth || 1024;
    doc.querySelectorAll('body *').forEach((el) => {
      if (D().isOwn(el) || el.hasAttribute('data-unbound-stack')) return;
      const cs = root.getComputedStyle(el);
      const multi = cs.display.includes('grid') || ((cs.display.includes('flex')) && !cs.flexDirection.startsWith('column'));
      if (!multi || el.children.length < 2) return;
      if (el.closest('nav, [role="navigation"], header')) return; // keep menus as they are
      const w = el.getBoundingClientRect().width;
      if (w && w < vw * 0.5) return;
      setAttr(el, 'data-unbound-stack', '');
      count('singleColumn');
    });
  }

  // ---------------------------------------------------------------------
  // focusMode: hide clutter, outline the main content.
  // ---------------------------------------------------------------------
  const CLUTTER = 'aside, [role="complementary"], [class*="advert" i], [id*="advert" i], [class*="ad-slot" i], [class*="banner" i]:not(header), ' +
    '[class*="newsletter" i], [class*="promo" i], [class*="popup" i], [class*="modal-overlay" i], [class*="sidebar" i], [id*="sidebar" i], ' +
    'iframe[src*="ads"], iframe[src*="doubleclick"], [class*="related" i], [class*="recommend" i]';
  function focusMode(doc) {
    const main = findMainContent(doc);
    if (main && !main.hasAttribute('data-unbound-main')) { setAttr(main, 'data-unbound-main', ''); }
    doc.querySelectorAll(CLUTTER).forEach((el) => {
      if (D().isOwn(el) || el.hasAttribute('data-unbound-hidden')) return;
      if (main && (el.contains(main) || main.contains(el) && el.matches('form, form *'))) return;
      setAttr(el, 'data-unbound-hidden', '');
      count('focusMode');
    });
    // Sticky or fixed overlays that are not the header pull attention away.
    doc.querySelectorAll('body *').forEach((el) => {
      if (D().isOwn(el) || el.hasAttribute('data-unbound-hidden')) return;
      const pos = root.getComputedStyle(el).position;
      if ((pos === 'fixed' || pos === 'sticky') && !el.matches('header, nav, [role="banner"], [role="navigation"], [role="dialog"], dialog') && !(main && el.contains(main))) {
        setAttr(el, 'data-unbound-hidden', '');
        count('focusMode');
      }
    });
  }

  // ---------------------------------------------------------------------
  // formSteps: long forms one step at a time, with progress.
  // ---------------------------------------------------------------------
  const FIELD_SEL = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea';
  function formSteps(model, doc) {
    model.forms.forEach(({ el: form }) => {
      if (isFixed(form, 'steps')) return;
      const fields = form.querySelectorAll(FIELD_SEL);
      if (fields.length < 5) return; // short forms are fine as they are

      // Build groups from the form's direct children. A fieldset is one step;
      // otherwise every 3 fields make a step. Children without fields (like the
      // submit button) belong to the last step.
      const kids = Array.from(form.children).filter((k) => !D().isOwn(k));
      const fieldsets = kids.filter((k) => k.tagName === 'FIELDSET');
      const steps = [];
      let current = [], inCurrent = 0;
      const tail = [];
      kids.forEach((k) => {
        const n = k.matches(FIELD_SEL) ? 1 : k.querySelectorAll(FIELD_SEL).length;
        if (n === 0) { if (steps.length || current.length) tail.push(k); return; }
        if (fieldsets.length >= 2) {
          if (k.tagName === 'FIELDSET') { if (current.length) steps.push(current); steps.push([k]); current = []; inCurrent = 0; }
          else current.push(k);
          return;
        }
        current.push(k); inCurrent += n;
        if (inCurrent >= 3) { steps.push(current); current = []; inCurrent = 0; }
      });
      if (current.length) steps.push(current);
      // Non-field blocks that sat between steps stay with the step before them;
      // anything after the last field (submit buttons) shows on the last step.
      if (steps.length < 2) return;

      markFixed(form, 'steps');
      let index = 0;
      const nav = doc.createElement('div');
      nav.setAttribute('data-unbound-ui', 'steps');
      nav.className = 'unbound-steps-nav';
      nav.innerHTML = '<button type="button" data-step="back">Back</button>' +
        '<span class="unbound-steps-label" aria-live="polite"></span>' +
        '<button type="button" data-step="next">Next</button>';
      const label = nav.querySelector('.unbound-steps-label');
      const back = nav.querySelector('[data-step="back"]');
      const next = nav.querySelector('[data-step="next"]');

      const tailSet = new Set(tail);
      const allKids = kids;
      function render() {
        allKids.forEach((k) => {
          const stepOf = steps.findIndex((s) => s.includes(k));
          let show;
          if (stepOf >= 0) show = stepOf === index;
          else if (tailSet.has(k)) {
            // Between-step blocks follow the previous step; trailing blocks show last.
            const pos = allKids.indexOf(k);
            const lastFieldPos = Math.max.apply(null, steps[steps.length - 1].map((x) => allKids.indexOf(x)));
            if (pos > lastFieldPos) show = index === steps.length - 1;
            else {
              let owner = 0;
              steps.forEach((s, i) => { if (s.some((x) => allKids.indexOf(x) < pos)) owner = i; });
              show = owner === index;
            }
          } else show = index === 0; // content before the first field (intro text)
          if (show) k.removeAttribute('data-unbound-step-hidden');
          else k.setAttribute('data-unbound-step-hidden', '');
        });
        label.textContent = 'Step ' + (index + 1) + ' of ' + steps.length;
        back.disabled = index === 0;
        next.hidden = index === steps.length - 1;
        next.style.display = next.hidden ? 'none' : '';
      }
      back.addEventListener('click', () => { if (index > 0) { index--; render(); focusFirst(); } });
      next.addEventListener('click', () => {
        // Check this step's answers before moving on, using the site's own rules.
        const invalid = steps[index].flatMap((k) => (k.matches(FIELD_SEL) ? [k] : Array.from(k.querySelectorAll(FIELD_SEL)))).find((f) => f.checkValidity && !f.checkValidity());
        if (invalid) { if (invalid.reportValidity) invalid.reportValidity(); return; }
        if (index < steps.length - 1) { index++; render(); focusFirst(); }
      });
      function focusFirst() {
        const f = steps[index][0];
        const target = f.matches(FIELD_SEL) ? f : f.querySelector(FIELD_SEL);
        if (target && target.focus) target.focus();
      }
      form.insertBefore(addNode(nav), form.firstChild);
      render();
      undo.push(() => allKids.forEach((k) => k.removeAttribute('data-unbound-step-hidden')));
      count('formSteps', steps.length);
    });
  }

  // ---------------------------------------------------------------------
  // captions + visual alerts (deaf / hard of hearing)
  // ---------------------------------------------------------------------
  function captions(model, doc) {
    model.media.forEach(({ el, kind }) => {
      if (isFixed(el, 'captions')) return;
      markFixed(el, 'captions');
      const tracks = Array.from(el.textTracks || []);
      const cap = tracks.find((t) => t.kind === 'captions') || tracks.find((t) => t.kind === 'subtitles');
      if (cap) {
        const old = cap.mode;
        cap.mode = 'showing';
        undo.push(() => { cap.mode = old; });
        count('captions');
        return;
      }
      const nearby = el.parentElement && /transcript/i.test(el.parentElement.textContent || '');
      if (kind === 'video' || !nearby) {
        const note = doc.createElement('div');
        note.setAttribute('data-unbound-ui', 'notice');
        note.className = 'unbound-notice';
        note.setAttribute('role', 'note');
        note.textContent = kind === 'video'
          ? 'UNBOUND: this video has no captions. The site did not provide any.'
          : 'UNBOUND: no transcript was found for this audio.';
        el.insertAdjacentElement('afterend', addNode(note));
        count('captions');
      }
    });
  }

  let flashBound = false;
  function flash(doc) {
    doc = doc || root.document;
    const f = doc.createElement('div');
    f.setAttribute('data-unbound-ui', 'flash');
    f.className = 'unbound-flash';
    doc.body.appendChild(f);
    root.setTimeout(() => f.remove(), 900);
  }
  function onMediaPlay(e) {
    const t = e.target;
    if (t && (t.tagName === 'AUDIO' || (t.tagName === 'VIDEO' && !t.muted))) flash(t.ownerDocument);
  }
  function visualAlerts(doc) {
    if (flashBound) return;
    flashBound = true;
    doc.addEventListener('play', onMediaPlay, true);
    undo.push(() => { doc.removeEventListener('play', onMediaPlay, true); flashBound = false; });
  }

  // ---------------------------------------------------------------------
  // calmMotion: stop autoplay; GIF animation is frozen to its first frame.
  // ---------------------------------------------------------------------
  function calmMotion(model, doc) {
    model.media.forEach(({ el }) => {
      if (isFixed(el, 'calm')) return;
      if (el.autoplay || (!el.paused && el.currentTime < 2)) {
        markFixed(el, 'calm');
        try { el.pause(); } catch (e) { /* not playable yet */ }
        if (el.autoplay) { el.autoplay = false; undo.push(() => { el.autoplay = true; }); }
        count('calmMotion');
      }
    });
    doc.querySelectorAll('img[src$=".gif" i], img[src*=".gif?" i]').forEach((img) => {
      if (isFixed(img, 'calm') || !img.complete || !img.naturalWidth) return;
      try {
        const c = doc.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext && c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const still = c.toDataURL('image/png'); // throws for cross-origin GIFs
        const original = img.getAttribute('src');
        markFixed(img, 'calm');
        img.setAttribute('src', still);
        undo.push(() => img.setAttribute('src', original));
        count('calmMotion');
      } catch (e) {
        // Cross-origin GIF: we cannot read its pixels, so hide it behind a button.
        markFixed(img, 'calm');
        setAttr(img, 'data-unbound-step-hidden', '');
        const b = doc.createElement('button');
        b.setAttribute('data-unbound-ui', 'gif');
        b.className = 'unbound-notice';
        b.textContent = 'Animated image hidden. Show it';
        b.addEventListener('click', () => { img.removeAttribute('data-unbound-step-hidden'); b.remove(); });
        img.insertAdjacentElement('afterend', addNode(b));
        count('calmMotion');
      }
    });
  }

  // ---------------------------------------------------------------------
  // plainLanguage: swap hard words for everyday ones, keep the original as a tooltip.
  // ---------------------------------------------------------------------
  const PLAIN = {
    'terminate': 'end', 'commence': 'start', 'utilize': 'use', 'utilise': 'use', 'facilitate': 'help',
    'remuneration': 'pay', 'beneficiary': 'person who gets the money', 'obtain': 'get', 'purchase': 'buy',
    'subsequently': 'later', 'prior to': 'before', 'in accordance with': 'following', 'approximately': 'about',
    'sufficient': 'enough', 'insufficient': 'not enough', 'discontinue': 'stop', 'endeavour': 'try', 'endeavor': 'try',
    'expedite': 'speed up', 'mandatory': 'required', 'notwithstanding': 'despite',
    'pursuant to': 'under', 'aforementioned': 'this', 'reimbursement': 'paying you back', 'eligibility': 'who can get it',
    'eligible': 'allowed', 'authenticate': 'prove it is you', 'verification': 'checking', 'credentials': 'sign-in details',
    'expiration date': 'end date', 'deductible': 'amount you pay first',
    'physician': 'doctor', 'medication': 'medicine', 'residence': 'home',
    'correspondence': 'letters', 'inquiry': 'question', 'enquiry': 'question', 'assistance': 'help', 'additional': 'more',
    'demonstrate': 'show', 'indicate': 'show', 'initiate': 'start', 'modify': 'change', 'numerous': 'many',
    'proceed': 'go on', 'require': 'need', 'submit': 'send', 'terminate your subscription': 'stop paying'
  };
  const PLAIN_KEYS = Object.keys(PLAIN).sort((a, b) => b.length - a.length);
  const PLAIN_RE = new RegExp('\\b(' + PLAIN_KEYS.map((k) => k.replace(/ /g, '\\s+')).join('|') + ')\\b', 'gi');

  function plainLanguage(doc) {
    const walker = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || D().isOwn(p) || p.closest('script, style, textarea, input, select, option, code, pre, [contenteditable], .unbound-plain, button, label')) return 2; // FILTER_REJECT
        PLAIN_RE.lastIndex = 0;
        return PLAIN_RE.test(n.textContent) ? 1 : 3; // ACCEPT : SKIP
      }
    });
    const hits = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) hits.push(n);
    hits.forEach((node) => {
      const frag = doc.createDocumentFragment();
      const spans = [];
      let last = 0;
      const t = node.textContent;
      PLAIN_RE.lastIndex = 0;
      t.replace(PLAIN_RE, (m, _g, offset) => {
        frag.appendChild(doc.createTextNode(t.slice(last, offset)));
        const key = m.toLowerCase().replace(/\s+/g, ' ');
        let rep = PLAIN[key] || m;
        if (m[0] === m[0].toUpperCase()) rep = rep[0].toUpperCase() + rep.slice(1);
        const s = doc.createElement('span');
        s.className = 'unbound-plain';
        s.title = 'Original word: ' + m;
        s.textContent = rep;
        frag.appendChild(s);
        spans.push(s);
        last = offset + m.length;
        return m;
      });
      frag.appendChild(doc.createTextNode(t.slice(last)));
      const first = frag.firstChild;
      const nodes = Array.from(frag.childNodes);
      node.parentNode.replaceChild(frag, node);
      undo.push(() => {
        if (!first.parentNode) return;
        first.parentNode.insertBefore(node, first);
        nodes.forEach((x) => x.remove());
      });
      count('plainLanguage', spans.length);
    });
  }

  // ---------------------------------------------------------------------
  // Orchestration
  // ---------------------------------------------------------------------
  function applyClasses(features, settings, doc) {
    const html = doc.documentElement;
    Object.entries(CLASS_FOR).forEach(([f, cls]) => html.classList.toggle(cls, features.has(f)));
    if (features.has('textScale')) html.style.setProperty('--unbound-scale', String(settings.textScale || 1.25));
    else html.style.removeProperty('--unbound-scale');
  }

  /**
   * Apply every switched-on feature. Safe to call again and again: each fix
   * checks [data-unbound-fixed] first, so SYNC can call this on new content.
   */
  function apply(features, model, analysis, settings, doc) {
    doc = doc || root.document;
    applyClasses(features, settings || {}, doc);
    if (features.has('semanticRepair')) semanticRepair(model, doc);
    if (features.has('keyboardBoost')) keyboardBoost(model, doc);
    if (features.has('announcer')) ensureLive(doc);
    if (features.has('colorSafe')) colorSafe(analysis, doc);
    if (features.has('singleColumn')) singleColumn(doc);
    if (features.has('focusMode')) focusMode(doc);
    if (features.has('formSteps')) formSteps(model, doc);
    if (features.has('captions')) captions(model, doc);
    if (features.has('visualAlerts')) visualAlerts(doc);
    if (features.has('calmMotion')) calmMotion(model, doc);
    if (features.has('plainLanguage')) plainLanguage(doc);
    return Object.assign({}, stats);
  }

  /** Undo everything MORPH did, newest change first. */
  function reset(doc) {
    doc = doc || root.document;
    while (undo.length) { try { undo.pop()(); } catch (e) { /* element already gone */ } }
    Object.values(CLASS_FOR).forEach((cls) => doc.documentElement.classList.remove(cls));
    doc.documentElement.style.removeProperty('--unbound-scale');
    stats = {};
  }

  UNBOUND.morph = { apply, reset, announce, flash, findMainContent, makeRealButton, PLAIN, get stats() { return Object.assign({}, stats); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);

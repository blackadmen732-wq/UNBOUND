/*
 * UNBOUND · content/sync.js  — SYNC, keeping up with a living page.
 *
 * Modern sites change after they load: new results appear, a dialog opens,
 * a single-page app swaps the whole view. SYNC watches for that with a
 * MutationObserver and asks the engine to re-scan and re-apply. Because every
 * MORPH fix is idempotent ([data-unbound-fixed]), re-applying is cheap and
 * never doubles anything.
 *
 * Decisions:
 *  - Changes are batched (debounced 300 ms) so a page that updates 100 times
 *    a second does not make UNBOUND run 100 times a second.
 *  - Changes made by UNBOUND itself are ignored, or it would loop forever.
 *  - New alerts (role="alert"/"status") are spoken by the announcer and, for
 *    deaf users, flashed on screen.
 *
 * SYNC also keeps a person's REMEMBERED ANSWERS (memory and thinking,
 * older adults): ordinary answers like name or city are saved on this device
 * only (storage.local, never synced), per website. GUARD's sensitive fields
 * are never saved, and nothing is filled in until the person presses
 * "Fill in my saved answers".
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  let observer = null, timer = null;

  function isOwnMutation(m) {
    const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    if (t && UNBOUND.dom.isOwn(t)) return true;
    if (m.type === 'attributes' && /^data-unbound|^aria-label$|^role$|^tabindex$/.test(m.attributeName)) return true;
    const added = Array.from(m.addedNodes || []);
    return added.length > 0 && added.every((n) => n.nodeType === 1 ? n.hasAttribute('data-unbound-ui') || n.classList.contains('unbound-plain') : n.nodeType === 3 && n.parentElement && n.parentElement.closest('[data-unbound-ui], .unbound-plain'));
  }

  function alertsIn(m) {
    const out = [];
    Array.from(m.addedNodes || []).forEach((n) => {
      if (n.nodeType !== 1) return;
      if (n.matches('[role="alert"], [role="status"], [aria-live="assertive"]')) out.push(n);
      n.querySelectorAll && n.querySelectorAll('[role="alert"], [role="status"], [aria-live="assertive"]').forEach((x) => out.push(x));
    });
    const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    if (m.type === 'characterData' || m.type === 'childList') {
      const live = t && t.closest && t.closest('[role="alert"], [aria-live="assertive"]');
      if (live && !UNBOUND.dom.isOwn(live)) out.push(live);
    }
    return out;
  }

  function start(onChange, doc) {
    doc = doc || root.document;
    stop();
    observer = new root.MutationObserver((mutations) => {
      const real = mutations.filter((m) => !isOwnMutation(m));
      if (!real.length) return;
      const feats = UNBOUND.state ? UNBOUND.state.features : new Set();
      const alerts = new Set();
      real.forEach((m) => alertsIn(m).forEach((a) => alerts.add(a)));
      alerts.forEach((a) => {
        const msg = UNBOUND.dom.text(a);
        if (msg && feats.has('announcer') && !a.matches('[role="alert"], [aria-live]')) UNBOUND.morph.announce(msg, doc);
        if (msg && feats.has('visualAlerts')) UNBOUND.morph.flash(doc);
      });
      clearTimeout(timer);
      timer = root.setTimeout(() => onChange(real.length), 300);
    });
    observer.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'aria-invalid'] });
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(timer);
  }

  // ------------------------------------------------------------------
  // Remembered answers
  // ------------------------------------------------------------------
  const STORE_KEY = 'unbound.answers';
  let answerListener = null;

  function fieldKey(el) {
    const ac = (el.getAttribute('autocomplete') || '').trim();
    return (ac && ac !== 'on' && ac !== 'off' ? 'ac:' + ac : '') || (el.name ? 'n:' + el.name : '') || (el.id ? 'id:' + el.id : '') || ('l:' + UNBOUND.dom.accName(el).toLowerCase());
  }
  function rememberable(el) {
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return false;
    if (UNBOUND.guard.isSensitiveField(el)) return false;
    if (/^(password|file|hidden|submit|button|reset|image|checkbox|radio)$/.test(el.type)) return false;
    if ((el.getAttribute('autocomplete') || '') === 'off') return false; // the site asked browsers not to keep it
    return fieldKey(el) !== 'l:';
  }

  async function loadAnswers(origin) {
    const all = (await UNBOUND.api.get(STORE_KEY, {}, 'local')) || {};
    return all[origin] || {};
  }
  async function saveAnswer(origin, key, value) {
    const all = (await UNBOUND.api.get(STORE_KEY, {}, 'local')) || {};
    all[origin] = all[origin] || {};
    if (value) all[origin][key] = String(value).slice(0, 500);
    else delete all[origin][key];
    await UNBOUND.api.set(STORE_KEY, all, 'local');
  }

  function rememberAnswers(on, doc) {
    doc = doc || root.document;
    const origin = doc.location ? doc.location.origin : 'local';
    if (!on) {
      if (answerListener) doc.removeEventListener('change', answerListener, true);
      answerListener = null;
      doc.querySelectorAll('[data-unbound-ui="answers"]').forEach((n) => n.remove());
      return;
    }
    if (!answerListener) {
      answerListener = (e) => { if (rememberable(e.target)) saveAnswer(origin, fieldKey(e.target), e.target.value); };
      doc.addEventListener('change', answerListener, true);
    }
    return offerFill(origin, doc);
  }

  async function offerFill(origin, doc) {
    const saved = await loadAnswers(origin);
    if (!Object.keys(saved).length) return 0;
    let offers = 0;
    doc.querySelectorAll('form').forEach((form) => {
      if (UNBOUND.dom.isOwn(form) || form.querySelector('[data-unbound-ui="answers"]')) return;
      const matches = Array.from(form.elements).filter((el) => rememberable(el) && !el.value && saved[fieldKey(el)]);
      if (!matches.length) return;
      const box = doc.createElement('div');
      box.setAttribute('data-unbound-ui', 'answers');
      box.className = 'unbound-notice';
      box.textContent = 'UNBOUND remembers ' + matches.length + ' answer' + (matches.length > 1 ? 's' : '') + ' for this form.';
      const b = doc.createElement('button');
      b.type = 'button';
      b.textContent = 'Fill in my saved answers';
      b.addEventListener('click', () => {
        matches.forEach((el) => {
          if (el.value || !rememberable(el)) return; // never overwrite, never fill a sensitive field
          el.value = saved[fieldKey(el)];
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
        box.textContent = 'Filled ' + matches.length + '. Please check them before you send the form.';
      });
      box.appendChild(b);
      form.insertBefore(box, form.firstChild);
      offers++;
    });
    return offers;
  }

  UNBOUND.sync = { start, stop, rememberAnswers, loadAnswers, fieldKey, rememberable, STORE_KEY };
})(typeof globalThis !== 'undefined' ? globalThis : this);

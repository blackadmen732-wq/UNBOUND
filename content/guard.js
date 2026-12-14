/*
 * UNBOUND · content/guard.js  — GUARD, the safety layer.
 *
 * GUARD has one job: make sure UNBOUND never becomes a way to leak a secret
 * or press a button the person did not mean to press.
 *
 *  1. Sensitive fields (passwords, card numbers, security codes, government
 *     ID numbers, bank details, one-time codes) are detected and tagged.
 *     UNBOUND never fills them, never stores what is typed in them, and voice
 *     dictation refuses to type into them. The person types these themselves.
 *  2. Risky buttons (pay, buy, delete, transfer, submit an order...) are
 *     never pressed by a voice command or a numbered shortcut without a
 *     visible confirmation from the person first.
 *
 * GUARD is "locked on": profiles cannot switch it off (see profiles.js).
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  const SENSITIVE_AUTOCOMPLETE = /^(current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp|cc-exp-month|cc-exp-year|cc-name|cc-type|transaction-amount)$/;
  const SENSITIVE_NAME = /(pass(word|code)?|pwd|pin\b|cvv|cvc|csc|security.?code|card.?(num|no)|cc.?num|credit|iban|routing|account.?(num|no)|sort.?code|ssn|social.?security|tax.?id|passport|licen[cs]e.?(num|no)|member.?id|policy.?(num|no)|insurance.?(num|no|id)|patient.?id|nhs.?(num|no)|medicare|national.?id|otp|one.?time|2fa|mfa|verification.?code)/i;
  const RISKY_ACTION = /\b(pay|buy|purchase|checkout|check out|place order|order now|confirm order|delete|remove account|close account|transfer|send money|withdraw|subscribe|sign up|submit payment|donate|book now|unsubscribe)\b/i;

  function isSensitiveField(el) {
    if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return false;
    if (el.type === 'password') return true;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
    if (SENSITIVE_AUTOCOMPLETE.test(ac)) return true;
    const hay = [el.name, el.id, el.getAttribute('aria-label'), el.getAttribute('placeholder'),
      UNBOUND.dom ? UNBOUND.dom.accName(el) : ''].filter(Boolean).join(' ');
    return SENSITIVE_NAME.test(hay);
  }

  function isRiskyControl(el) {
    if (!el) return false;
    const name = UNBOUND.dom ? UNBOUND.dom.accName(el) : (el.textContent || '');
    if (RISKY_ACTION.test(name)) return true;
    // A submit button inside a form that holds a sensitive field is risky too.
    const form = el.form || (el.closest && el.closest('form'));
    const isSubmit = (el.tagName === 'BUTTON' && (el.type || 'submit') === 'submit') || (el.tagName === 'INPUT' && el.type === 'submit');
    return !!(form && isSubmit && Array.from(form.elements).some(isSensitiveField));
  }

  function tag(model) {
    let n = 0;
    model.fields.forEach((f) => {
      if (isSensitiveField(f.el)) {
        f.el.setAttribute('data-unbound-sensitive', 'true');
        n++;
      }
    });
    return n;
  }

  /*
   * Show a confirmation panel before UNBOUND itself activates a risky control.
   * Returns a Promise<boolean>. Built from real buttons so it works by
   * keyboard, voice ("yes" / "no") and screen reader.
   */
  function confirmAction(el, doc) {
    doc = doc || root.document;
    return new Promise((resolve) => {
      const name = (UNBOUND.dom ? UNBOUND.dom.accName(el) : '') || 'this button';
      const box = doc.createElement('div');
      box.setAttribute('data-unbound-ui', 'guard');
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-labelledby', 'unbound-guard-title');
      box.className = 'unbound-guard';
      box.innerHTML =
        '<p id="unbound-guard-title" class="unbound-guard-title"></p>' +
        '<p class="unbound-guard-text">This may spend money, send something or delete something. Do you want to press it?</p>' +
        '<div class="unbound-guard-actions"><button type="button" data-a="yes">Yes, press it</button>' +
        '<button type="button" data-a="no">No, cancel</button></div>';
      box.querySelector('.unbound-guard-title').textContent = 'Press "' + name + '"?';
      const done = (ok) => { box.remove(); UNBOUND.guard.pending = null; resolve(ok); };
      box.addEventListener('click', (e) => {
        const a = e.target.closest('button') && e.target.closest('button').dataset.a;
        if (a) done(a === 'yes');
      });
      box.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); });
      doc.body.appendChild(box);
      UNBOUND.guard.pending = done;
      const no = box.querySelector('[data-a="no"]');
      if (no.focus) no.focus();
    });
  }

  UNBOUND.guard = { isSensitiveField, isRiskyControl, tag, confirmAction, pending: null };
})(typeof globalThis !== 'undefined' ? globalThis : this);

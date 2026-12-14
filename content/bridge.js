/*
 * UNBOUND · content/bridge.js  — BRIDGE, from intent to the site's own controls.
 *
 * BRIDGE turns what a person means ("click 4", "click Book appointment",
 * "next field", "scroll down") into an action on the site's OWN controls.
 * Design decision: BRIDGE never fakes a form post or calls a site's API; it
 * clicks the real button or focuses the real field, so the site behaves
 * exactly as if the person had used a mouse. That keeps UNBOUND compatible
 * with any site and keeps the person in control.
 *
 * It also owns two input helpers:
 *  - tremorGuard: drops an accidental second click on the same control.
 *  - numberedTargets: a number badge on every control, for voice and switch use.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  // ------------------------------------------------------------------
  // tremorGuard
  // ------------------------------------------------------------------
  // 600 ms is long enough to catch tremor bounce, short enough that a person
  // pressing again on purpose is not blocked for long.
  const REPEAT_MS = 600;
  let lastTarget = null, lastTime = 0, tremorOn = false;

  function onClickCapture(e) {
    if (!e.isTrusted) return; // never block clicks UNBOUND itself makes
    const target = e.target.closest && e.target.closest(UNBOUND.dom.NATIVE_INTERACTIVE + ', [data-unbound-fixed~="button"]');
    if (!target || UNBOUND.dom.isOwn(target)) return;
    // Text fields and selects need repeated clicks to place the cursor.
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !/^(submit|button|checkbox|radio|reset|image)$/.test(target.type)) return;
    const now = Date.now();
    if (target === lastTarget && now - lastTime < REPEAT_MS) {
      e.preventDefault();
      e.stopImmediatePropagation();
      UNBOUND.bridge.blocked = (UNBOUND.bridge.blocked || 0) + 1;
      return;
    }
    lastTarget = target; lastTime = now;
  }
  function onDblClickCapture(e) {
    if (!e.isTrusted) return;
    const t = e.target.closest && e.target.closest('a[href], button, [role="button"], input[type="submit"]');
    if (t && !UNBOUND.dom.isOwn(t)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  function tremorGuard(on, doc) {
    doc = doc || root.document;
    if (on === tremorOn) return;
    tremorOn = on;
    if (on) {
      doc.addEventListener('click', onClickCapture, true);
      doc.addEventListener('dblclick', onDblClickCapture, true);
    } else {
      doc.removeEventListener('click', onClickCapture, true);
      doc.removeEventListener('dblclick', onDblClickCapture, true);
    }
  }

  // ------------------------------------------------------------------
  // numberedTargets
  // ------------------------------------------------------------------
  let numbers = [];      // index+1 -> element
  let layer = null;
  let numbersOn = false;

  function controls(doc) {
    const model = UNBOUND.atlas.scan(doc);
    const list = model.interactive.map((c) => c.el).concat(model.fakeButtons.map((b) => b.el));
    // Visual order: top to bottom, then left to right.
    return list.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return Math.abs(ra.top - rb.top) > 8 ? ra.top - rb.top : ra.left - rb.left;
    });
  }

  function drawNumbers(doc) {
    doc = doc || root.document;
    numbers = controls(doc);
    if (!layer) {
      layer = doc.createElement('div');
      layer.setAttribute('data-unbound-ui', 'numbers');
      layer.setAttribute('aria-hidden', 'true'); // screen readers get names, not badges
      doc.body.appendChild(layer);
    }
    layer.textContent = '';
    const sx = root.scrollX || 0, sy = root.scrollY || 0;
    numbers.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const b = doc.createElement('span');
      b.className = 'unbound-badge';
      b.textContent = String(i + 1);
      b.style.left = Math.max(0, r.left + sx - 6) + 'px';
      b.style.top = Math.max(0, r.top + sy - 10) + 'px';
      layer.appendChild(b);
      el.setAttribute('data-unbound-number', String(i + 1));
    });
  }
  let redrawTimer = null;
  function scheduleRedraw() {
    clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => drawNumbers(), 150);
  }
  function numberedTargets(on, doc) {
    doc = doc || root.document;
    if (on) {
      drawNumbers(doc);
      if (!numbersOn) {
        root.addEventListener('scroll', scheduleRedraw, { passive: true });
        root.addEventListener('resize', scheduleRedraw);
      }
    } else if (numbersOn) {
      root.removeEventListener('scroll', scheduleRedraw);
      root.removeEventListener('resize', scheduleRedraw);
      if (layer) { layer.remove(); layer = null; }
      doc.querySelectorAll('[data-unbound-number]').forEach((el) => el.removeAttribute('data-unbound-number'));
      numbers = [];
    }
    numbersOn = on;
  }

  // ------------------------------------------------------------------
  // Commands: shared by voice (ECHO), the command bar and tests.
  // ------------------------------------------------------------------
  function findByName(query, doc) {
    const q = query.toLowerCase().trim();
    const list = controls(doc).map((el) => ({ el, name: UNBOUND.dom.accName(el).toLowerCase() })).filter((c) => c.name);
    return (list.find((c) => c.name === q) ||
            list.find((c) => c.name.startsWith(q)) ||
            list.find((c) => c.name.includes(q)) || {}).el || null;
  }

  async function activate(el, doc) {
    if (!el) return { ok: false, say: 'I could not find that.' };
    if (UNBOUND.guard.isRiskyControl(el)) {
      const yes = await UNBOUND.guard.confirmAction(el, doc);
      if (!yes) return { ok: false, say: 'Cancelled.' };
    }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(submit|button|checkbox|radio|reset|image)$/.test(el.type)) {
      el.focus();
      return { ok: true, say: 'In ' + (UNBOUND.dom.accName(el) || 'the field') + '.' };
    }
    if (el.focus) el.focus();
    el.click();
    return { ok: true, say: 'Pressed ' + (UNBOUND.dom.accName(el) || 'it') + '.' };
  }

  function moveField(dir, doc) {
    doc = doc || root.document;
    const fields = UNBOUND.atlas.scan(doc).fields.map((f) => f.el).filter((el) => UNBOUND.dom.isVisible(el) && !el.closest('[data-unbound-step-hidden]'));
    if (!fields.length) return { ok: false, say: 'There are no fields here.' };
    const i = fields.indexOf(doc.activeElement);
    const next = fields[(i + dir + fields.length) % fields.length];
    next.focus();
    return { ok: true, say: UNBOUND.dom.accName(next) || 'Next field' };
  }

  /**
   * Run one plain-language command. Returns { ok, say } where `say` is the
   * feedback that ECHO speaks and the command bar shows.
   */
  async function run(command, doc) {
    doc = doc || root.document;
    const c = String(command || '').toLowerCase().replace(/[.!?]+$/, '').trim();
    let m;
    if (!c) return { ok: false, say: '' };
    if ((m = /^(?:click|press|tap|open|choose|select)\s+(?:number\s+)?(\d+)$/.exec(c)) || (m = /^(\d+)$/.exec(c))) {
      if (!numbers.length) drawNumbers(doc);
      return activate(numbers[Number(m[1]) - 1], doc);
    }
    if ((m = /^(?:click|press|tap|open|choose|select)\s+(.+)$/.exec(c))) return activate(findByName(m[1], doc), doc);
    if (/^(show|hide) numbers$/.test(c)) { numberedTargets(c.startsWith('show'), doc); return { ok: true, say: c.startsWith('show') ? 'Numbers on.' : 'Numbers off.' }; }
    if (/^(scroll )?down$|^page down$/.test(c)) { root.scrollBy && root.scrollBy(0, (root.innerHeight || 800) * 0.8); return { ok: true, say: 'Scrolled down.' }; }
    if (/^(scroll )?up$|^page up$/.test(c)) { root.scrollBy && root.scrollBy(0, -(root.innerHeight || 800) * 0.8); return { ok: true, say: 'Scrolled up.' }; }
    if (/^(go to )?top$/.test(c)) { root.scrollTo && root.scrollTo(0, 0); return { ok: true, say: 'At the top.' }; }
    if (/^(go )?back$/.test(c)) { root.history.back(); return { ok: true, say: 'Going back.' }; }
    if (/^next( field)?$/.test(c)) return moveField(1, doc);
    if (/^previous( field)?$/.test(c)) return moveField(-1, doc);
    if (/^next step$/.test(c)) return activate(doc.querySelector('[data-unbound-ui="steps"] [data-step="next"]'), doc);
    if (/^(previous|last) step$/.test(c)) return activate(doc.querySelector('[data-unbound-ui="steps"] [data-step="back"]'), doc);
    if ((m = /^(?:type|write|enter)\s+(.+)$/.exec(c))) {
      const el = doc.activeElement;
      if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return { ok: false, say: 'Move to a field first, for example say "next field".' };
      if (UNBOUND.guard.isSensitiveField(el)) return { ok: false, say: 'This field is private. Please type it yourself.' };
      const original = String(command).replace(/^\s*(type|write|enter)\s+/i, '');
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
      if (setter && setter.set) setter.set.call(el, original); else el.value = original; // works with React-style inputs
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, say: 'Typed.' };
    }
    if (/^(read|read page|read this)$/.test(c)) return UNBOUND.echo.readPage(doc);
    if (/^(stop|stop reading|quiet)$/.test(c)) { UNBOUND.echo.stopReading(); return { ok: true, say: '' }; }
    if (/^(yes|confirm)$/.test(c) && UNBOUND.guard.pending) { UNBOUND.guard.pending(true); return { ok: true, say: 'Confirmed.' }; }
    if (/^(no|cancel)$/.test(c) && UNBOUND.guard.pending) { UNBOUND.guard.pending(false); return { ok: true, say: 'Cancelled.' }; }
    if (/^(help|what can i say)$/.test(c)) {
      return { ok: true, say: 'Say: click and a number or a name, show numbers, next field, type and your words, next step, scroll down, scroll up, go back, read page, stop.' };
    }
    return { ok: false, say: 'Sorry, I did not understand "' + command + '". Say help for the list.' };
  }

  UNBOUND.bridge = { _clickGuard: onClickCapture, tremorGuard, numberedTargets, run, findByName, drawNumbers, blocked: 0, get numbers() { return numbers.slice(); } };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/*
 * UNBOUND · content/echo.js  — ECHO, voice in and voice out.
 *
 * Voice in: the browser's built-in speech recognition (Web Speech API). Each
 * phrase heard is handed to BRIDGE.run(), the same command runner the typed
 * command bar uses, so voice and keyboard always behave identically.
 *
 * Voice out: the browser's built-in speech synthesis reads the page, a
 * selection, or BRIDGE's feedback aloud.
 *
 * Privacy decision: UNBOUND sends nothing to any server of its own. Speech
 * recognition is provided by the browser (some browsers process it on their
 * own servers; that is the browser's service, not UNBOUND's). Where the API
 * is missing (Firefox today), the command bar still works by typing.
 */
(function (root) {
  'use strict';
  const UNBOUND = (root.UNBOUND = root.UNBOUND || {});

  const Recognition = root.SpeechRecognition || root.webkitSpeechRecognition || null;
  const synth = root.speechSynthesis || null;

  // ------------------------------------------------------------------
  // Speaking
  // ------------------------------------------------------------------
  let queue = [];
  let reading = false;

  function say(text, opts) {
    if (!synth || !text) return;
    const u = new root.SpeechSynthesisUtterance(text);
    u.rate = (opts && opts.rate) || 0.95;
    u.lang = (root.document.documentElement.lang || root.navigator.language || 'en');
    if (opts && opts.onend) u.onend = opts.onend;
    synth.speak(u);
  }

  function stopReading() {
    reading = false;
    queue = [];
    if (synth) synth.cancel();
    root.document.querySelectorAll('.unbound-reading').forEach((el) => el.classList.remove('unbound-reading'));
  }

  function readBlocks(blocks) {
    stopReading();
    queue = blocks.slice();
    reading = true;
    const next = () => {
      root.document.querySelectorAll('.unbound-reading').forEach((el) => el.classList.remove('unbound-reading'));
      if (!reading || !queue.length) { reading = false; return; }
      const el = queue.shift();
      el.classList.add('unbound-reading');
      if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
      if (synth) say(UNBOUND.dom.text(el), { onend: next });
      else next();
    };
    next();
  }

  function readPage(doc) {
    doc = doc || root.document;
    const main = UNBOUND.morph.findMainContent(doc) || doc.body;
    const blocks = Array.from(main.querySelectorAll('h1, h2, h3, h4, p, li, label, td, blockquote'))
      .filter((el) => !UNBOUND.dom.isOwn(el) && UNBOUND.dom.isVisible(el) && UNBOUND.dom.text(el).length > 1 && !el.closest('[data-unbound-step-hidden]'));
    if (!blocks.length) return { ok: false, say: 'There is nothing to read here.' };
    if (!synth) return { ok: false, say: 'This browser cannot read aloud.' };
    readBlocks(blocks);
    return { ok: true, say: '' };
  }

  // Read-aloud on selection: select text, press Alt+R (or the Read button).
  let readAloudOn = false;
  function onKey(e) {
    if (e.altKey && !e.shiftKey && (e.key === 'r' || e.key === 'R' || e.code === 'KeyR')) {
      const sel = root.getSelection && String(root.getSelection()).trim();
      if (sel) { stopReading(); say(sel); }
      else readPage();
      e.preventDefault();
    }
    if (e.key === 'Escape' && reading) stopReading();
  }
  function readAloud(on, doc) {
    doc = doc || root.document;
    if (on === readAloudOn) return;
    readAloudOn = on;
    if (on) doc.addEventListener('keydown', onKey, true);
    else { doc.removeEventListener('keydown', onKey, true); stopReading(); }
  }

  // ------------------------------------------------------------------
  // Command bar (typed or spoken commands)
  // ------------------------------------------------------------------
  let bar = null, rec = null, listening = false, voiceWanted = false;

  function status(msg) {
    if (!bar) return;
    const s = bar.querySelector('.unbound-cmd-status');
    s.textContent = msg || '';
    s.style.display = msg ? '' : 'none';
  }

  async function runAndReport(text) {
    const out = await UNBOUND.bridge.run(text);
    status(out.say);
    if (out.say && (voiceWanted || UNBOUND.state && UNBOUND.state.features.has('readAloud'))) say(out.say);
    if (UNBOUND.state && UNBOUND.state.features.has('announcer') && out.say) UNBOUND.morph.announce(out.say);
    return out;
  }

  function openBar(doc, focus) {
    doc = doc || root.document;
    focus = focus !== false;
    if (bar) { if (focus) bar.querySelector('input').focus(); return bar; }
    bar = doc.createElement('form');
    bar.setAttribute('data-unbound-ui', 'cmdbar');
    bar.setAttribute('role', 'search');
    bar.setAttribute('aria-label', 'UNBOUND commands');
    bar.className = 'unbound-cmdbar';
    // Built with DOM calls (no innerHTML) so no page text can ever become markup.
    const el = (tag, attrs, text) => {
      const n = doc.createElement(tag);
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
      if (text) n.textContent = text;
      return bar.appendChild(n);
    };
    el('span', { class: 'unbound-cmd-status', role: 'status', style: 'display:none' });
    const input = el('input', { type: 'text', 'aria-label': 'Command, for example: click 4', placeholder: 'Say or type: click 4, next field, read page', autocomplete: 'off' });
    if (Recognition) el('button', { type: 'button', 'data-cmd': 'mic', 'aria-pressed': 'false' }, 'Voice');
    el('button', { type: 'button', 'data-cmd': 'close', 'aria-label': 'Close command bar' }, 'Close');
    bar.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = input.value;
      input.value = '';
      await runAndReport(v);
    });
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.cmd === 'close') closeBar();
      if (b.dataset.cmd === 'mic') toggleVoice();
    });
    bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBar(); });
    doc.body.appendChild(bar);
    if (focus) input.focus(); // never steal focus when the bar opens with the page
    return bar;
  }
  function closeBar() {
    stopVoice();
    if (bar) { bar.remove(); bar = null; }
  }

  function startVoice() {
    if (!Recognition) { status('Voice is not available in this browser. You can type commands.'); return false; }
    voiceWanted = true;
    if (listening) return true;
    rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = root.document.documentElement.lang || root.navigator.language || 'en-US';
    rec.onresult = (e) => {
      const r = e.results[e.results.length - 1];
      if (r.isFinal) runAndReport(r[0].transcript);
    };
    rec.onerror = (e) => { status(e.error === 'not-allowed' ? 'Microphone permission was not given for this site.' : 'Voice error: ' + e.error); };
    // Browsers stop listening after silence; restart while the person wants voice.
    rec.onend = () => { listening = false; if (voiceWanted) { try { rec.start(); listening = true; } catch (err) { /* already starting */ } } };
    try { rec.start(); listening = true; } catch (err) { /* ignore */ }
    if (bar) { const m = bar.querySelector('[data-cmd="mic"]'); if (m) { m.setAttribute('aria-pressed', 'true'); m.textContent = 'Listening'; } }
    status('Listening. Say "help" for commands.');
    return true;
  }
  function stopVoice() {
    voiceWanted = false;
    if (rec) { try { rec.stop(); } catch (e) { /* ignore */ } }
    listening = false;
    if (bar) { const m = bar.querySelector('[data-cmd="mic"]'); if (m) { m.setAttribute('aria-pressed', 'false'); m.textContent = 'Voice'; } }
  }
  function toggleVoice() { if (voiceWanted) stopVoice(); else startVoice(); }

  // voiceControl feature: keep the command bar on screen, ready for the mic.
  function voiceControl(on, doc) {
    if (on) openBar(doc, false);
    else closeBar();
  }

  UNBOUND.echo = {
    say, readPage, stopReading, readAloud, openBar, closeBar, voiceControl, startVoice, stopVoice,
    supported: { recognition: !!Recognition, synthesis: !!synth }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

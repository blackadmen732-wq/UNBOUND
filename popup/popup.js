/*
 * UNBOUND · popup/popup.js
 *
 * The toolbar popup: pick profiles, switch UNBOUND on or off (everywhere or
 * for this site), and see what it found and fixed on the current page.
 * Every change is written to storage; the content script listens for the
 * change and re-adapts the page immediately (see content/main.js).
 */
(function () {
  'use strict';
  const { api, PROFILES, DEFAULT_SETTINGS } = window.UNBOUND;
  const ext = api.ext;
  const $ = (id) => document.getElementById(id);

  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let tab = null, host = '';

  async function save() {
    await api.set('settings', settings);
    render();
    setTimeout(refreshReport, 400);
  }

  function render() {
    $('enabled').checked = settings.enabled;
    $('site-on').checked = !settings.disabledSites.includes(host);
    $('site-on').disabled = !settings.enabled || !host;
    $('host').textContent = host || 'this page';
    document.querySelectorAll('#profiles input').forEach((cb) => { cb.checked = settings.profiles.includes(cb.value); });
    const scaleOn = window.UNBOUND.resolveFeatures(settings, host).has('textScale');
    $('scale-box').hidden = !scaleOn;
    $('scale').value = settings.textScale;
    $('scale-out').textContent = Math.round(settings.textScale * 100) + '%';
  }

  function buildProfiles() {
    const box = $('profiles');
    PROFILES.forEach((p) => {
      const label = document.createElement('label');
      label.className = 'profile';
      label.innerHTML = '<input type="checkbox"><span class="p-name"></span><span class="p-hint"></span>';
      const cb = label.querySelector('input');
      cb.value = p.id;
      label.querySelector('.p-name').textContent = p.name;
      label.querySelector('.p-hint').textContent = p.hint;
      cb.addEventListener('change', () => {
        const set = new Set(settings.profiles);
        if (cb.checked) set.add(p.id); else set.delete(p.id);
        settings.profiles = PROFILES.map((x) => x.id).filter((id) => set.has(id));
        save();
      });
      box.appendChild(label);
    });
  }

  function describe(report) {
    if (!report) return 'UNBOUND cannot run on this page (browser pages and the extension store are protected).';
    const b = report.totalBarriers, f = report.totalFixes;
    const parts = [];
    parts.push(b === 0 ? 'No barriers found.' : b + ' barrier' + (b === 1 ? '' : 's') + ' found.');
    if (report.features.length > 1) parts.push(f + ' change' + (f === 1 ? '' : 's') + ' made for you.');
    else parts.push('Pick a profile below to fix them.');
    if (report.sensitiveFields) parts.push(report.sensitiveFields + ' private field' + (report.sensitiveFields === 1 ? '' : 's') + ' protected.');
    return parts.join(' ');
  }

  async function refreshReport() {
    if (!tab || !ext.tabs) return;
    try {
      const report = await ext.tabs.sendMessage(tab.id, { type: 'unbound:get-report' });
      $('report').textContent = describe(report);
    } catch (e) {
      $('report').textContent = describe(null);
    }
  }

  async function init() {
    buildProfiles();
    settings = Object.assign({}, DEFAULT_SETTINGS, await api.get('settings', {}));
    if (ext && ext.tabs) {
      const tabs = await ext.tabs.query({ active: true, currentWindow: true });
      tab = tabs[0];
      try { host = new URL(tab.url).hostname; } catch (e) { host = ''; }
    }
    render();
    refreshReport();

    $('enabled').addEventListener('change', (e) => { settings.enabled = e.target.checked; save(); });
    $('site-on').addEventListener('change', (e) => {
      const off = new Set(settings.disabledSites);
      if (e.target.checked) off.delete(host); else off.add(host);
      settings.disabledSites = Array.from(off);
      save();
    });
    let t = null;
    $('scale').addEventListener('input', (e) => {
      settings.textScale = Number(e.target.value);
      $('scale-out').textContent = Math.round(settings.textScale * 100) + '%';
      clearTimeout(t); t = setTimeout(save, 250); // don't write storage on every pixel of the slider
    });
    $('cmd').addEventListener('click', async () => {
      if (tab) await ext.tabs.sendMessage(tab.id, { type: 'unbound:open-command-bar' }).catch(() => {});
      window.close();
    });
    $('read').addEventListener('click', async () => {
      if (tab) await ext.tabs.sendMessage(tab.id, { type: 'unbound:read-page' }).catch(() => {});
      window.close();
    });
    $('options').addEventListener('click', () => ext.runtime.openOptionsPage());
  }

  init();
})();

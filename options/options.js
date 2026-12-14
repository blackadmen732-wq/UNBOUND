/*
 * UNBOUND · options/options.js — the full settings page (also the first-run welcome).
 */
(function () {
  'use strict';
  const { api, PROFILES, FEATURES, DEFAULT_SETTINGS, resolveFeatures } = window.UNBOUND;
  const $ = (id) => document.getElementById(id);
  let settings = Object.assign({}, DEFAULT_SETTINGS);

  async function save() { await api.set('settings', settings); render(); }

  function profileFeatures() {
    return resolveFeatures(Object.assign({}, settings, { overrides: {}, disabledSites: [], enabled: true }));
  }

  function render() {
    $('enabled').checked = settings.enabled;
    document.querySelectorAll('#profiles input').forEach((cb) => { cb.checked = settings.profiles.includes(cb.value); });
    const fromProfiles = profileFeatures();
    const on = resolveFeatures(Object.assign({}, settings, { enabled: true, disabledSites: [] }));
    document.querySelectorAll('#features input').forEach((cb) => {
      cb.checked = on.has(cb.value);
      const src = cb.closest('label').querySelector('.src');
      src.textContent = cb.value in settings.overrides ? 'your choice' : (fromProfiles.has(cb.value) ? 'from profile' : '');
    });
    $('scale').value = settings.textScale;
    $('scale-out').textContent = Math.round(settings.textScale * 100) + '%';
    const ul = $('sites');
    ul.textContent = '';
    if (!settings.disabledSites.length) { const li = document.createElement('li'); li.textContent = 'None.'; ul.appendChild(li); }
    settings.disabledSites.forEach((h) => {
      const li = document.createElement('li');
      li.textContent = h + ' ';
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = 'Turn back on';
      b.setAttribute('aria-label', 'Turn UNBOUND back on for ' + h);
      b.addEventListener('click', () => { settings.disabledSites = settings.disabledSites.filter((x) => x !== h); save(); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function build() {
    PROFILES.forEach((p) => {
      const l = document.createElement('label');
      l.className = 'profile';
      l.innerHTML = '<input type="checkbox"><span class="p-name"></span><span class="p-hint"></span>';
      l.querySelector('input').value = p.id;
      l.querySelector('.p-name').textContent = p.name;
      l.querySelector('.p-hint').textContent = p.hint;
      l.querySelector('input').addEventListener('change', (e) => {
        const s = new Set(settings.profiles);
        if (e.target.checked) s.add(p.id); else s.delete(p.id);
        settings.profiles = PROFILES.map((x) => x.id).filter((id) => s.has(id));
        save();
      });
      $('profiles').appendChild(l);
    });
    Object.entries(FEATURES).forEach(([id, f]) => {
      const l = document.createElement('label');
      l.className = 'feature';
      l.innerHTML = '<input type="checkbox"><span><span class="f-label"></span> <span class="src"></span></span><span class="part"></span>';
      const cb = l.querySelector('input');
      cb.value = id;
      l.querySelector('.f-label').textContent = f.label;
      l.querySelector('.part').textContent = f.part;
      if (f.locked) { cb.disabled = true; cb.checked = true; l.title = 'GUARD is always on to keep your private details safe.'; }
      cb.addEventListener('change', () => {
        const fromProfiles = profileFeatures().has(id);
        const o = Object.assign({}, settings.overrides);
        if (cb.checked === fromProfiles) delete o[id]; else o[id] = cb.checked;
        settings.overrides = o;
        save();
      });
      $('features').appendChild(l);
    });
  }

  async function countAnswers() {
    const all = (await api.get('unbound.answers', {}, 'local')) || {};
    const n = Object.values(all).reduce((a, site) => a + Object.keys(site).length, 0);
    $('mem-count').textContent = n ? n + ' saved answer' + (n === 1 ? '' : 's') + ' on ' + Object.keys(all).length + ' site' + (Object.keys(all).length === 1 ? '' : 's') + '.' : 'No saved answers.';
  }

  async function init() {
    build();
    settings = Object.assign({}, DEFAULT_SETTINGS, await api.get('settings', {}));
    render();
    countAnswers();
    $('enabled').addEventListener('change', (e) => { settings.enabled = e.target.checked; save(); });
    $('reset-overrides').addEventListener('click', () => { settings.overrides = {}; save(); });
    let t;
    $('scale').addEventListener('input', (e) => {
      settings.textScale = Number(e.target.value);
      $('scale-out').textContent = Math.round(settings.textScale * 100) + '%';
      clearTimeout(t); t = setTimeout(save, 250);
    });
    $('clear-answers').addEventListener('click', async () => { await api.set('unbound.answers', {}, 'local'); countAnswers(); });
  }
  init();
})();

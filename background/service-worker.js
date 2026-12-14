/*
 * UNBOUND · background/service-worker.js
 *
 * The background part is deliberately tiny. All adapting happens inside the
 * page (content scripts), so UNBOUND keeps working even while the browser has
 * put this worker to sleep. The worker only:
 *   - writes default settings on first install,
 *   - handles keyboard shortcuts (Alt+Shift+U on/off, Alt+Shift+K commands),
 *   - shows the number of barriers found on the toolbar badge.
 *
 * Chrome and Edge run this as a service worker; Firefox and Safari run it as
 * an event page with the shared scripts listed in their manifest (see
 * scripts/build.mjs). The importScripts guard makes one file work for both.
 */
/* global importScripts */
if (typeof importScripts === 'function' && !(self.UNBOUND && self.UNBOUND.api)) {
  importScripts('/shared/api.js', '/shared/profiles.js');
}

(function (root) {
  'use strict';
  const UNBOUND = root.UNBOUND;
  const ext = UNBOUND.api.ext;
  const action = ext.action || ext.browserAction;

  ext.runtime.onInstalled.addListener(async (details) => {
    const existing = await UNBOUND.api.get('settings', null);
    if (!existing) await UNBOUND.api.set('settings', UNBOUND.DEFAULT_SETTINGS);
    if (details.reason === 'install' && ext.runtime.openOptionsPage) {
      // First run: open the welcome / setup page so the person picks a profile.
      ext.runtime.openOptionsPage();
    }
  });

  async function activeTab() {
    const tabs = await ext.tabs.query({ active: true, currentWindow: true });
    return tabs && tabs[0];
  }

  if (ext.commands && ext.commands.onCommand) {
    ext.commands.onCommand.addListener(async (command) => {
      const tab = await activeTab();
      if (!tab) return;
      if (command === 'toggle-unbound') {
        const settings = Object.assign({}, UNBOUND.DEFAULT_SETTINGS, await UNBOUND.api.get('settings', {}));
        let host = '';
        try { host = new URL(tab.url).hostname; } catch (e) { return; }
        const off = new Set(settings.disabledSites);
        if (off.has(host)) off.delete(host); else off.add(host);
        settings.disabledSites = Array.from(off);
        await UNBOUND.api.set('settings', settings);
      } else if (command === 'open-command-bar') {
        ext.tabs.sendMessage(tab.id, { type: 'unbound:open-command-bar' }).catch(() => {});
      }
    });
  }

  // Badge: how many barriers PRISM found on the page in this tab.
  ext.runtime.onMessage.addListener((msg, sender) => {
    if (!msg || msg.type !== 'unbound:report' || !sender.tab || !action) return;
    const text = msg.total > 0 ? (msg.total > 99 ? '99+' : String(msg.total)) : '';
    action.setBadgeText({ tabId: sender.tab.id, text });
    action.setBadgeBackgroundColor && action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: msg.active ? '#000000' : '#777777' });
  });
})(self);

# UNBOUND architecture and design decisions

UNBOUND is a browser extension that adapts any website to the person using it.
This document explains how it is built and why, so every decision can be
understood, changed, debugged and defended.

## The engine

```
settings (storage.sync)
   │
   ▼
resolveFeatures()  ── profiles.js: 12 profiles → small independent features
   │
   ▼
ATLAS  scan the page            content/atlas.js
   │
   ▼
PRISM  list the barriers        content/prism.js   (each tied to a WCAG 2.2 criterion)
   │
   ├──► GUARD  tag private fields, gate risky buttons     content/guard.js
   ▼
MORPH  change the page          content/morph.js   (CSS classes + reversible DOM repairs)
BRIDGE intent → site controls   content/bridge.js  (tremor guard, numbers, commands)
ECHO   voice in / voice out     content/echo.js    (Web Speech API)
   │
   ▼
SYNC   watch for changes, re-run; remembered answers   content/sync.js
```

`content/main.js` runs this loop. The popup, settings page and background
worker only read and write settings; the page itself reacts to the change.

## Decisions

### 1. Profiles are bundles of features
A profile ("Hand tremor") is a list of features ("bigTargets", "tremorGuard").
People can combine profiles, and switch any single feature on or off on the
settings page. *Why:* real people rarely fit one box; a person with low vision
and a tremor gets the union. Each feature can be tested alone. Adding a
profile is one line in `shared/profiles.js`.

### 2. No bundler, no framework, no dependencies at runtime
Content scripts are plain JavaScript files listed in order in
`manifest.json`. They share one namespace object, `UNBOUND`. *Why:* content
scripts of one extension share an isolated world, so a module loader adds
nothing; the site's own scripts cannot see UNBOUND's variables. Zero runtime
dependencies means nothing to audit, no supply-chain risk, and the shipped
code is exactly the code in the repository (also a store review requirement:
no remote or minified code).

### 3. Page-wide changes are CSS classes on `<html>`
High contrast, zoom, spacing, motion and so on are classes backed by
`content/unbound.css`. *Why:* switching a feature off is removing a class,
with no reload. `!important` is used deliberately: a person's access needs
must win over site styles, in the same spirit as user style sheets in the
CSS cascade.

### 4. DOM repairs are reversible and idempotent
Every DOM change MORPH makes goes through `setAttr`/`addNode`, which record an
undo step. Fixed elements get `data-unbound-fixed`. *Why:* turning UNBOUND off
restores the page exactly (tested), and SYNC can re-run MORPH on new content
as often as needed without doubling anything.

### 5. Repair meaning, never change behaviour
MORPH adds roles, labels, alt text, notices and steps. It never removes site
content, never changes what a form submits and never calls a site's API.
BRIDGE clicks the site's own buttons. *Why:* it keeps every site working and
keeps the person in control; UNBOUND cannot break a checkout or a booking.

### 6. GUARD is always on
Private fields (passwords, card numbers and codes, government and insurance ID
numbers, one-time codes) are detected and tagged. UNBOUND never stores them,
never fills them and refuses to dictate into them. Risky buttons (pay, buy,
delete, transfer...) are never pressed by a voice command or a number
without an on-screen confirmation. *Why:* an assistive tool must never become
a way to leak a secret or spend money by mistake. GUARD cannot be switched off
in settings.

### 7. Remembered answers stay on the device
Ordinary answers (name, city) are saved in `storage.local`, per website, and
only filled when the person presses "Fill in my saved answers". Settings, by
contrast, use `storage.sync` so a profile follows the person to every device.
*Why:* settings are not personal data; form answers are.

### 8. Heuristics, clearly labelled
Some repairs have to guess: a label from a placeholder, alt text from a file
name. Guessed alt text starts with "Image:" so nobody mistakes it for a real
description. *Why:* a guessed name is far better than nothing for a screen
reader user, but it should never pretend to be more than it is.

### 9. One code base for every browser
The WebExtensions API is shared by Chrome, Edge, Firefox and Safari.
`shared/api.js` hides the `chrome.*` / `browser.*` difference.
`scripts/build.mjs` only rewrites `manifest.json` per browser (background
declaration, Firefox add-on id, non-persistent background for iOS).

## What UNBOUND cannot do
- Change a site's server, time limits or CAPTCHAs.
- Read the pixels of cross-origin GIFs (they are hidden behind a button instead).
- Run on browser pages (`chrome://`, the extension stores): browsers forbid it.
- Write captions for a video that has none: it turns on captions that exist
  and says clearly when there are none.

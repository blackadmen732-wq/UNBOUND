<p align="center"><img src="assets/wordmark-black.png" alt="UNBOUND" height="48"></p>

# UNBOUND

**UNBOUND adapts any website to the way each person sees, hears, moves and thinks.**

Most websites are built for one kind of user. UNBOUND is a browser extension
that rebuilds each page, live, for the person in front of it: bigger targets
for a shaking hand, high contrast for low vision, real buttons and labels for a
screen reader, words instead of colour, one step at a time for attention and
memory, voice control, captions, calm motion, and an "Easy" preset that puts the
essentials together. It works on any site, without the site changing anything.

One code base runs in **Chrome, Edge, Firefox and Safari (Mac, iPhone and iPad)**.

## Who it helps

| Profile | What UNBOUND changes |
|---|---|
| Hand tremor | 44px targets, accidental double taps ignored |
| Low vision | Zoom, high contrast, one column |
| Blind / screen reader | Div "buttons" become real buttons, fields get labels, images get alt text, page language and main landmark set, changes announced |
| Colour blind | Words and icons added where colour alone carried meaning, links underlined |
| Dyslexia | WCAG text spacing, soft background, read aloud (Alt+R) |
| ADHD / attention | Focus mode hides clutter, long forms shown one step at a time |
| Voice only | Every control numbered and named, voice commands |
| Keyboard or switch | Thick focus outline, skip link, everything reachable |
| Deaf / hard of hearing | Captions turned on, videos without captions flagged, visual flash when sound plays |
| Memory and thinking | Plain words for hard words, form steps, remembered answers |
| Autism, seizures, motion | Animations and autoplay stopped, GIFs frozen, calmer colours |
| Easy (older adults) | The essentials in one preset |

Profiles can be combined, and every single change can be switched on or off in
settings.

## How it works

```
ATLAS scan ─► PRISM barriers ─► GUARD safety ─► MORPH / BRIDGE / ECHO adapt ─► SYNC keeps up
```

- **ATLAS** (`content/atlas.js`) reads the page: controls, headings, images, fields, media, landmarks. It also finds "fake buttons" (clickable `div`s) that keyboards and screen readers cannot reach.
- **PRISM** (`content/prism.js`) lists barriers, each tied to a WCAG 2.2 criterion: missing alt text, unlabeled fields, empty buttons, low contrast (WCAG luminance maths), small targets, colour-only meaning, missing captions, autoplay.
- **GUARD** (`content/guard.js`) tags private fields (passwords, card numbers, ID and insurance numbers, one-time codes) so they are never stored, filled or dictated into, and asks for confirmation before UNBOUND presses any risky button (pay, buy, delete, transfer). Always on.
- **MORPH** (`content/morph.js`) applies the fixes: page-wide changes are CSS classes on `<html>`; structural repairs are recorded in an undo log so switching off restores the page exactly.
- **BRIDGE** (`content/bridge.js`) turns intent into the site's own controls: tremor guard, numbered targets and a command runner ("click 4", "click Book", "next field", "type Leeds", "next step").
- **ECHO** (`content/echo.js`) is voice in and out, using the browser's built-in Web Speech API.
- **SYNC** (`content/sync.js`) watches the page with a `MutationObserver` and re-adapts new content; it also keeps remembered answers on the device.

Design decisions and their reasons are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Install for testing

### Chrome or Edge
1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder (the one with `manifest.json`).
4. Pin UNBOUND, click it, and pick what helps you.

### Firefox
1. Run `npm run build`.
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and pick `dist/firefox/manifest.json`.

### Safari on Mac, iPhone and iPad
Needs a Mac with Xcode. Run `./platforms/safari/convert.sh com.yourteam.unbound`
and follow [platforms/safari/README.md](platforms/safari/README.md).

### Try it without installing
Serve the folder (`npx http-server .`) and open
`http://localhost:8080/test-pages/clinic.html?demo`.

## Shortcuts and commands

- **Alt+Shift+U**: UNBOUND on or off for the current site.
- **Alt+Shift+K**: command bar. Type a command, or press **Voice** and say it.
- **Alt+R** (with read aloud on): read the selection or the page.
- Commands: `click 4`, `click Book`, `show numbers`, `next field`, `type Leeds`, `next step`, `scroll down`, `go back`, `read page`, `stop`, `help`.

## Develop and test

```bash
npm install       # jsdom, only for tests
npm test          # 24 automated checks
npm run check     # syntax check
npm run build     # dist/chrome, dist/edge, dist/firefox, dist/safari  (add -- --zip for store packages)
```

See [docs/TESTING.md](docs/TESTING.md) for the in-browser checklist.

## Privacy

UNBOUND has no server and sends nothing anywhere. It asks for one permission,
`storage`. Settings sync through the browser's own account sync; remembered
form answers stay on the device and never include passwords, card numbers, ID
numbers or codes. Voice recognition is provided by the browser itself.

## Limits

UNBOUND cannot change a site's server, time limits or CAPTCHAs, cannot run on
browser-internal pages, and cannot invent captions a video does not have. It
never types passwords or card numbers: GUARD hands those back to the person.

## Project layout

```
manifest.json        Chrome / Edge manifest (source of all builds)
shared/              api.js (cross-browser shim), profiles.js (profiles and features), ui.css
content/             the engine: atlas, prism, guard, morph, bridge, echo, sync, main, unbound.css
background/          service worker: defaults, shortcuts, toolbar badge
popup/ options/      toolbar popup and settings page
test-pages/          clinic test page with built-in barriers, demo harness
tests/               automated tests
scripts/             build.mjs (all browsers), check-syntax.mjs
platforms/safari/    Mac and iOS conversion
docs/                architecture and testing
```

## AI assistance disclosure

This section records how AI was used, as required by the competition rules.

- **Human-led:** the UNBOUND concept, its name and brand, the choice of the 12
  groups, the engine part names (ATLAS, PRISM, MORPH, BRIDGE, GUARD, ECHO,
  SYNC), and every product and architecture decision are the team's. All code
  is reviewed and approved by the team before it is merged.
- **AI-assisted:** an AI coding assistant helped draft the first version of the
  extension code, tests, test page and documentation from the team's
  specification. Commits made with that help carry a `Co-Authored-By` line in
  the git history, so assisted contributions can be told apart from
  human-written ones.
- No AI service is used by the extension at runtime.

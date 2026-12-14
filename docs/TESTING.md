# Testing UNBOUND

## Automated (any computer with Node 20+)

```bash
npm install     # installs jsdom, used only by the tests
npm test        # 24 checks
npm run check   # syntax check of every shipped script
npm run build   # builds dist/chrome, dist/edge, dist/firefox, dist/safari
```

`tests/engine.test.js` loads the real content scripts into a jsdom browser
window on `test-pages/clinic.html` and checks every profile, GUARD, SYNC and a
full restore when everything is switched off. `tests/build.test.js` checks the
manifest of every browser target.

Firefox's official linter also passes with 0 errors and 0 warnings:

```bash
npx web-ext lint --source-dir dist/firefox
```

## In a real browser (checklist)

jsdom has no layout engine, so these need a real browser. Load the extension
(see README), open `test-pages/clinic.html` and go through:

| Profile | Check |
|---|---|
| Hand tremor | Buttons and links are at least 44px tall; a fast double tap on "Call us" fires once. |
| Low vision | Page zooms to the chosen size; black background, white text, yellow links; layout is one column. |
| Blind / screen reader | With VoiceOver or NVDA: menu items are announced as buttons; every field has a name; Tab reaches "Call us"; the "Skip to main content" link appears on first Tab. |
| Colour blind | The member ID error says "Error"; the referral line says "Done"; "Date of visit" says "(required)". |
| Dyslexia | Wider letter and line spacing, cream background; select text and press Alt+R to hear it. |
| ADHD | Sidebar ad and the yellow promo bar are gone; the form shows "Step 1 of 3". |
| Voice only | Command bar at the bottom; press Voice, say "show numbers", then "click" and a number; "click pay deposit" asks for confirmation first. |
| Keyboard or switch | Thick black focus outline on every focused item. |
| Deaf / hard of hearing | A notice under the video says it has no captions; playing audio flashes the screen edge yellow. |
| Memory and thinking | "prior to" reads "before" (hover shows the original); type a city, reload, and "Fill in my saved answers" appears. |
| Autism, seizures, motion | The spinner and promo stop moving; the GIF is frozen; colours are softer. |
| Easy | Big targets, larger text, plain words and calm motion together. |

Also check: the toolbar badge shows the barrier count; Alt+Shift+U switches
UNBOUND off for the site and back on; turning every profile off returns the
page to its original look.

## Without installing anything

Open `test-pages/clinic.html?demo` (served from any local web server, for
example `npx http-server .` in the project folder, then
`http://localhost:8080/test-pages/clinic.html?demo`). A black demo bar loads
the real engine into the page and lets you tick profiles to see before and
after.

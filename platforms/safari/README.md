# UNBOUND on Safari (Mac, iPhone and iPad)

Safari runs the same web extension code as Chrome, Edge and Firefox. Apple
only asks that it ships inside a small "container" app, which Xcode builds.

## What you need

- A Mac with Xcode 15 or later (free from the Mac App Store).
- To run on your own Mac and iPhone: a free Apple ID is enough.
- To publish on the App Store: an Apple Developer Program membership.

## Steps

1. On the Mac, in the project folder, run:

   ```bash
   ./platforms/safari/convert.sh com.yourteam.unbound
   ```

   This builds `dist/safari` and runs Apple's `safari-web-extension-converter`,
   which creates `platforms/safari/xcode/UNBOUND/UNBOUND.xcodeproj` with a
   macOS target and an iOS target.

2. Open the project in Xcode. Under *Signing & Capabilities*, choose your team
   for every target.

3. **Mac:** pick the `UNBOUND (macOS)` scheme and press Run. Then in Safari:
   *Settings > Extensions*, tick UNBOUND, and allow it on all websites.
   While developing unsigned builds, turn on *Develop > Allow Unsigned
   Extensions* (enable the Develop menu in *Settings > Advanced* first).

4. **iPhone / iPad:** connect the device, pick the `UNBOUND (iOS)` scheme and
   press Run. On the device: *Settings > Apps > Safari > Extensions >
   UNBOUND*, turn it on and set *All Websites* to *Allow*. The UNBOUND
   button then appears in Safari's address bar menu.

## Differences on Safari

- Background code runs as a non-persistent page (required on iOS); the
  build script sets this for you.
- Voice commands use Safari's built-in speech recognition. The first time,
  Safari asks for microphone permission for that website.
- Keyboard shortcuts (Alt+Shift+U / K) work on Mac. On iPhone and iPad use
  the toolbar popup instead.
- `storage.sync` may not sync between devices on Safari; settings still save
  on each device.

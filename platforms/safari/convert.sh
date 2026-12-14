#!/usr/bin/env bash
# UNBOUND · platforms/safari/convert.sh
#
# Turns the shared web extension into a Safari app for Mac AND iPhone/iPad.
# Run this on a Mac with Xcode 15 or later installed.
#
#   ./platforms/safari/convert.sh com.yourteam.unbound
#
# Apple ships Safari extensions inside a small app. Apple's own converter
# (xcrun safari-web-extension-converter) wraps our dist/safari folder in an
# Xcode project with a macOS app target and an iOS app target. The extension
# code is copied in unchanged.
set -euo pipefail

BUNDLE_ID="${1:-}"
if [[ -z "$BUNDLE_ID" ]]; then
  echo "Usage: $0 <bundle-id>   (for example com.yourteam.unbound)" >&2
  exit 1
fi
if ! command -v xcrun >/dev/null 2>&1; then
  echo "xcrun not found. This step needs a Mac with Xcode installed." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
node "$ROOT/scripts/build.mjs"

OUT="$ROOT/platforms/safari/xcode"
mkdir -p "$OUT"

xcrun safari-web-extension-converter "$ROOT/dist/safari" \
  --project-location "$OUT" \
  --app-name "UNBOUND" \
  --bundle-identifier "$BUNDLE_ID" \
  --swift \
  --copy-resources \
  --no-open \
  --no-prompt \
  --force

echo
echo "Done. Open $OUT/UNBOUND/UNBOUND.xcodeproj in Xcode."
echo "Pick the 'UNBOUND (macOS)' or 'UNBOUND (iOS)' scheme and press Run."

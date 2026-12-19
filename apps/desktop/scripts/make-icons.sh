#!/usr/bin/env bash
# Draws the app icon and installer background from the logo, and builds build/icon.icns.
set -euo pipefail
cd "$(dirname "$0")/.."
swiftc -O scripts/make-art.swift -o /tmp/ergo-make-art
/tmp/ergo-make-art src/logo-black.png build
rm -rf build/icon.iconset && mkdir build/icon.iconset
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon-1024.png --out build/icon.iconset/icon_${s}x${s}.png >/dev/null
  sips -z $((s * 2)) $((s * 2)) build/icon-1024.png --out build/icon.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns build/icon.iconset -o build/icon.icns
rm -rf build/icon.iconset
# The setup window shows the same icon.
sips -z 160 160 build/icon-1024.png --out src/logo.png >/dev/null

# Next.js metadata icons and a multi-resolution ICO for browser tabs.
web=../web/src/app
mv build/web-icon.png "$web/icon.png"
sips -z 180 180 "$web/icon.png" --out "$web/apple-icon.png" >/dev/null
icons=$(mktemp -d)
trap 'rm -rf "$icons"' EXIT
for size in 16 32 48 64; do
  sips -z "$size" "$size" "$web/icon.png" --out "$icons/$size.png" >/dev/null
done
node scripts/favicon.cjs "$web" "$icons"
echo "icons ready"
